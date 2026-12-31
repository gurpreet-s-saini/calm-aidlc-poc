export type CalmNodeType =
  | "actor"
  | "webclient"
  | "service"
  | "database"
  | "system"
  | "network"
  | "data-asset";

export type DataClassification = "PUBLIC" | "INTERNAL" | "PII" | "CONFIDENTIAL";

export interface CalmInterface {
  "unique-id": string;
  protocol: string;
  host?: string;
  port?: number;
  path?: string;
}

export interface CalmControlRequirement {
  "requirement-url": string;
  config: {
    "control-id": string;
    name: string;
    description: string;
    enforcement?: "MANDATORY" | "DEFAULT";
    inheritedFrom?: HierarchyLevel;
    [key: string]: unknown;
  };
}

export interface CalmControl {
  description: string;
  requirements: CalmControlRequirement[];
}

export interface CalmNode {
  "unique-id": string;
  "node-type": CalmNodeType;
  name: string;
  description: string;
  interfaces?: CalmInterface[];
  controls?: Record<string, CalmControl>;
  metadata: {
    owner: string;
    dataClassification: DataClassification;
    criticality: "low" | "medium" | "high" | "critical";
    sourceFiles?: string[];
    sourceTokenCount?: number;
    techStack?: string;
    discoveredFrom?: "live-repo-scan" | "petclinic-snapshot" | "calm-diff-proposal";
    [key: string]: unknown;
  };
}

export interface CalmRelationship {
  "unique-id": string;
  description: string;
  protocol?: string;
  "relationship-type": {
    connects?: {
      source: { node: string; interfaces?: string[] };
      destination: { node: string; interfaces?: string[] };
    };
    interacts?: {
      actor: string;
      nodes: string[];
    };
    "composed-of"?: {
      container: string;
      nodes: string[];
    };
  };
  controls?: Record<string, CalmControl>;
}

export interface CalmArchitecture {
  $schema: string;
  "unique-id": string;
  name: string;
  description: string;
  metadata?: Record<string, unknown>;
  nodes: CalmNode[];
  relationships: CalmRelationship[];
  controls?: Record<string, CalmControl>;
}

export type HierarchyLevel = "ENTERPRISE" | "DOMAIN" | "SYSTEM" | "NODE";

export interface HierarchyRule {
  id: string;
  level: HierarchyLevel;
  scope: string;
  domain: string;
  enforcement: "MANDATORY" | "DEFAULT";
  title: string;
  description: string;
  constraints: Record<string, unknown>;
}

export interface DownstreamPolicyPacket {
  targetNodeId: string;
  resolvedAt: string;
  inheritanceChain: HierarchyLevel[];
  effectiveRules: HierarchyRule[];
  blockedOverrides: Array<{ ruleId: string; reason: string }>;
  mergedConstraints: Record<string, unknown>;
}

export interface ContextCatalogEntry {
  nodeId: string;
  nodeType: CalmNodeType;
  summary: string;
  dataClassification: DataClassification;
  endpoints: string[];
  sourceFiles: string[];
  estimatedFullCodeTokens: number;
  catalogSummaryTokens: number;
  neighbors: string[];
}

export interface ValidationViolation {
  code: string;
  severity: "ERROR" | "WARNING";
  nodeOrRelId: string;
  ruleId: string;
  message: string;
  remediation: string;
}

export interface ValidationReport {
  valid: boolean;
  schemaValid: boolean;
  checkedAt: string;
  totalChecks: number;
  violations: ValidationViolation[];
}

export interface OrchestratorRequest {
  featureName: string;
  featureGoal: string;
  targetNodeIds: string[];
  tokenBudget?: number;
  simulateNonCompliant?: boolean;
}

export interface OrchestratorResponse {
  mode: "live-llm" | "deterministic-calm-engine";
  featureName: string;
  tokenTelemetry: {
    naiveFullRepoTokens: number;
    calmScopedPromptTokens: number;
    tokensSaved: number;
    savingsPercent: number;
    tokenBudget: number;
    withinBudget: boolean;
    includedNodeIds: string[];
    prunedNodeIds: string[];
  };
  downstreamPolicyPacket: DownstreamPolicyPacket;
  assembledPromptPreview: string;
  proposedCalmDiff: {
    addedNodes: CalmNode[];
    addedRelationships: CalmRelationship[];
  };
  mergedArchitecture: CalmArchitecture;
  validationReport: ValidationReport;
  springBootImplementationPlan: Array<{
    file: string;
    purpose: string;
    enforcedRules: string[];
    codeSnippet: string;
  }>;
}
