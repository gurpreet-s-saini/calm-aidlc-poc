import fs from "fs";
import path from "path";
import { CalmArchitecture, DownstreamPolicyPacket, HierarchyLevel, HierarchyRule } from "../types/calm";

const LEVEL_ORDER: Record<HierarchyLevel, number> = {
  ENTERPRISE: 1,
  DOMAIN: 2,
  SYSTEM: 3,
  NODE: 4
};

export function loadHierarchyRules(): HierarchyRule[] {
  const rulesPath = path.resolve(process.cwd(), "standards/enterprise-rules.json");
  const raw = JSON.parse(fs.readFileSync(rulesPath, "utf-8"));
  return raw.rules as HierarchyRule[];
}

export function resolveDownstreamPolicy(
  arch: CalmArchitecture,
  targetNodeId: string,
  attemptedNodeOverrides?: Record<string, unknown>
): DownstreamPolicyPacket {
  const allRules = loadHierarchyRules();
  const domain = String(arch.metadata?.domain || "general");
  const systemId = arch["unique-id"];

  const applicable = allRules
    .filter((rule) => {
      if (rule.level === "ENTERPRISE") return rule.scope === "*";
      if (rule.level === "DOMAIN") return rule.scope === domain;
      if (rule.level === "SYSTEM") return rule.scope === systemId;
      if (rule.level === "NODE") return rule.scope === targetNodeId;
      return false;
    })
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);

  const mergedConstraints: Record<string, unknown> = {};
  const lockedKeys = new Map<string, string>();
  const blockedOverrides: Array<{ ruleId: string; reason: string }> = [];

  for (const rule of applicable) {
    for (const [key, value] of Object.entries(rule.constraints)) {
      if (lockedKeys.has(key)) {
        blockedOverrides.push({
          ruleId: rule.id,
          reason: `Cannot override MANDATORY parent constraint '${key}' locked by ${lockedKeys.get(key)}.`
        });
        continue;
      }
      mergedConstraints[key] = value;
      if (rule.enforcement === "MANDATORY") {
        lockedKeys.set(key, `${rule.level}:${rule.id}`);
      }
    }
  }

  if (attemptedNodeOverrides) {
    for (const [key, val] of Object.entries(attemptedNodeOverrides)) {
      if (lockedKeys.has(key) && mergedConstraints[key] !== val) {
        blockedOverrides.push({
          ruleId: `DOWNSTREAM-OVERRIDE:${targetNodeId}`,
          reason: `Blocked attempt by '${targetNodeId}' to change '${key}' to '${String(val)}'; locked by ${lockedKeys.get(key)}.`
        });
      } else {
        mergedConstraints[key] = val;
      }
    }
  }

  return {
    targetNodeId,
    resolvedAt: new Date().toISOString(),
    inheritanceChain: ["ENTERPRISE", "DOMAIN", "SYSTEM", "NODE"],
    effectiveRules: applicable,
    blockedOverrides,
    mergedConstraints
  };
}

export function embedHierarchyControlsIntoCalm(
  arch: CalmArchitecture,
  policy: DownstreamPolicyPacket
): CalmArchitecture {
  const controls: CalmArchitecture["controls"] = { ...(arch.controls || {}) };

  for (const rule of policy.effectiveRules) {
    if (!controls[rule.domain]) {
      controls[rule.domain] = {
        description: `Inherited ${rule.domain} controls propagated from ${rule.level} hierarchy.`,
        requirements: []
      };
    }

    const exists = controls[rule.domain].requirements.some(
      (r) => r.config["control-id"] === rule.id
    );

    if (!exists) {
      controls[rule.domain].requirements.push({
        "requirement-url": "https://calm.finos.org/release/1.3/meta/control-requirement.json",
        config: {
          "control-id": rule.id,
          name: rule.title,
          description: rule.description,
          enforcement: rule.enforcement,
          inheritedFrom: rule.level,
          ...rule.constraints
        }
      });
    }
  }

  return { ...arch, controls };
}
