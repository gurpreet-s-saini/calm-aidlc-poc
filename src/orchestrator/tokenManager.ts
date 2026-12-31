import { ContextCatalogEntry, DownstreamPolicyPacket } from "../types/calm";
import { estimateTokens } from "../catalog/contextCatalog";

export interface ScopedContextResult {
  includedEntries: ContextCatalogEntry[];
  prunedNodeIds: string[];
  assembledPrompt: string;
  naiveFullRepoTokens: number;
  calmScopedPromptTokens: number;
  tokensSaved: number;
  savingsPercent: number;
  withinBudget: boolean;
}

export function buildTokenBudgetedContext(
  catalog: ContextCatalogEntry[],
  targetNodeIds: string[],
  policy: DownstreamPolicyPacket,
  featureGoal: string,
  tokenBudget = 1600
): ScopedContextResult {
  const catalogMap = new Map(catalog.map((c) => [c.nodeId, c]));
  const selectedIds = new Set<string>();

  for (const id of targetNodeIds) {
    if (catalogMap.has(id)) {
      selectedIds.add(id);
      const entry = catalogMap.get(id)!;
      for (const neighbor of entry.neighbors) {
        selectedIds.add(neighbor);
      }
    }
  }

  if (selectedIds.size === 0 && catalog.length > 0) {
    selectedIds.add(catalog[0].nodeId);
  }

  const includedEntries = catalog.filter((c) => selectedIds.has(c.nodeId));
  const prunedNodeIds = catalog.filter((c) => !selectedIds.has(c.nodeId)).map((c) => c.nodeId);

  const naiveFullRepoTokens = catalog.reduce((sum, c) => sum + c.estimatedFullCodeTokens, 0) + 4200;

  const compactRules = policy.effectiveRules.map(
    (r) => `- [${r.level}/${r.enforcement}] ${r.id}: ${r.title} (${JSON.stringify(r.constraints)})`
  );

  const compactNodes = includedEntries.map(
    (e) => `- ${e.nodeId} | ${e.summary} | Endpoints: ${e.endpoints.join(", ") || "none"}`
  );

  const assembledPrompt = [
    `=== CALM 1.3 SCOPED ARCHITECTURE CONTEXT ===`,
    `Feature Request: ${featureGoal}`,
    ``,
    `[1. Relevant Legacy Subgraph (1-Hop Pruned)]`,
    ...compactNodes,
    ``,
    `[2. Inherited Hierarchy Rules (ENTERPRISE -> DOMAIN -> SYSTEM -> NODE)]`,
    ...compactRules,
    ``,
    `[3. Required Output Contract]`,
    `Return ONLY: (a) Valid CALM 1.3 JSON diff (addedNodes, addedRelationships), (b) Attached compliance controls, and (c) Spring Boot 3 integration file plan.`
  ].join("\n");

  const calmScopedPromptTokens = estimateTokens(assembledPrompt);
  const tokensSaved = Math.max(0, naiveFullRepoTokens - calmScopedPromptTokens);
  const savingsPercent = Number(((tokensSaved / naiveFullRepoTokens) * 100).toFixed(1));

  return {
    includedEntries,
    prunedNodeIds,
    assembledPrompt,
    naiveFullRepoTokens,
    calmScopedPromptTokens,
    tokensSaved,
    savingsPercent,
    withinBudget: calmScopedPromptTokens <= tokenBudget
  };
}
