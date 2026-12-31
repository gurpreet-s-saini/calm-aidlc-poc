import fs from "fs";
import path from "path";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { CalmArchitecture, DownstreamPolicyPacket, ValidationReport, ValidationViolation } from "../types/calm";

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const standardSchemaPath = path.resolve(process.cwd(), "standards/calm-node-standard.schema.json");
const standardSchema = JSON.parse(fs.readFileSync(standardSchemaPath, "utf-8"));
const validateCalmStandard = ajv.compile(standardSchema);

export function validateAgainstStandardsAndRules(
  arch: CalmArchitecture,
  policy: DownstreamPolicyPacket
): ValidationReport {
  const violations: ValidationViolation[] = [];
  let totalChecks = 0;

  // 1. JSON Schema 2020-12 Technical Standard check
  totalChecks++;
  const schemaValid = Boolean(validateCalmStandard(arch));
  if (!schemaValid && validateCalmStandard.errors) {
    for (const err of validateCalmStandard.errors) {
      violations.push({
        code: "CALM_SCHEMA_VIOLATION",
        severity: "ERROR",
        nodeOrRelId: err.instancePath || "architecture",
        ruleId: "CALM-STANDARD-2020-12",
        message: `${err.instancePath} ${err.message}`,
        remediation: "Ensure all nodes/relationships conform to standards/calm-node-standard.schema.json."
      });
    }
  }

  const nodeMap = new Map(arch.nodes.map((n) => [n["unique-id"], n]));

  // 2. ENT-SEC-001: Enforce HTTPS/TLS 1.3
  for (const rel of arch.relationships) {
    totalChecks++;
    const proto = (rel.protocol || "").toLowerCase();
    if (proto === "http" || proto === "ws" || proto === "plain-tcp") {
      violations.push({
        code: "INSECURE_PROTOCOL",
        severity: "ERROR",
        nodeOrRelId: rel["unique-id"],
        ruleId: "ENT-SEC-001",
        message: `Relationship '${rel["unique-id"]}' uses insecure protocol '${rel.protocol}'.`,
        remediation: "Upgrade protocol to 'https' (TLS 1.3) or 'wss' before deployment."
      });
    }
  }

  // 3. ENT-ARCH-003: Forbid direct webclient -> database connections
  for (const rel of arch.relationships) {
    const conn = rel["relationship-type"].connects;
    if (!conn) continue;
    totalChecks++;
    const src = nodeMap.get(conn.source.node);
    const dst = nodeMap.get(conn.destination.node);
    if (src?.["node-type"] === "webclient" && dst?.["node-type"] === "database") {
      violations.push({
        code: "DIRECT_UI_DB_ACCESS",
        severity: "ERROR",
        nodeOrRelId: rel["unique-id"],
        ruleId: "ENT-ARCH-003",
        message: `Web client '${src["unique-id"]}' connects directly to database '${dst["unique-id"]}'.`,
        remediation: "Route all database queries through an authenticated Spring Boot service node."
      });
    }
  }

  // 4. ENT-DATA-002: Enforce PII redaction control on any node connecting to an llm-provider
  for (const rel of arch.relationships) {
    const conn = rel["relationship-type"].connects;
    if (!conn) continue;
    const src = nodeMap.get(conn.source.node);
    const dst = nodeMap.get(conn.destination.node);
    if ((dst?.metadata?.category === "llm-provider" || dst?.["unique-id"]?.includes("llm")) && src) {
      totalChecks++;
      const hasPiiControl = Boolean(
        src.controls?.compliance?.requirements?.some(
          (r) => r.config["control-id"] === "ENT-DATA-002" && r.config.piiRedactionEnabled === true
        )
      );
      if (!hasPiiControl && policy.mergedConstraints.requirePiiRedactionForAi) {
        violations.push({
          code: "MISSING_PII_REDACTION_GATE",
          severity: "ERROR",
          nodeOrRelId: src["unique-id"],
          ruleId: "ENT-DATA-002",
          message: `Node '${src["unique-id"]}' sends prompts to external LLM '${dst["unique-id"]}' without an enabled PII redaction control.`,
          remediation: "Attach CALM compliance control ENT-DATA-002 with piiRedactionEnabled: true and implement PiiRedactionFilter."
        });
      }
    }
  }

  // 5. SYS-PET-001: New service endpoints must use /api/v1/ prefix
  for (const node of arch.nodes) {
    if (node.metadata.discoveredFrom === "calm-diff-proposal" && node["node-type"] === "service") {
      totalChecks++;
      const badInterface = (node.interfaces || []).find((i) => i.path && !i.path.startsWith("/api/v1/"));
      if (badInterface) {
        violations.push({
          code: "LEGACY_API_VERSION_VIOLATION",
          severity: "ERROR",
          nodeOrRelId: node["unique-id"],
          ruleId: "SYS-PET-001",
          message: `Proposed service '${node["unique-id"]}' exposes '${badInterface.path}', violating the /api/v1/ versioning standard.`,
          remediation: "Prefix all new REST endpoints with /api/v1/ to protect legacy Thymeleaf MVC routes."
        });
      }
    }
  }

  return {
    valid: schemaValid && violations.filter((v) => v.severity === "ERROR").length === 0,
    schemaValid,
    checkedAt: new Date().toISOString(),
    totalChecks,
    violations
  };
}
