import { CalmArchitecture, ContextCatalogEntry } from "../types/calm";

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function buildContextCatalog(arch: CalmArchitecture): ContextCatalogEntry[] {
  const adjacency = new Map<string, Set<string>>();

  for (const node of arch.nodes) {
    adjacency.set(node["unique-id"], new Set());
  }

  for (const rel of arch.relationships) {
    const conn = rel["relationship-type"].connects;
    if (conn) {
      adjacency.get(conn.source.node)?.add(conn.destination.node);
      adjacency.get(conn.destination.node)?.add(conn.source.node);
    }
    const inter = rel["relationship-type"].interacts;
    if (inter) {
      for (const n of inter.nodes) {
        adjacency.get(inter.actor)?.add(n);
        adjacency.get(n)?.add(inter.actor);
      }
    }
  }

  return arch.nodes.map((node) => {
    const endpoints = (node.interfaces || []).map(
      (i) => `${i.protocol}://${i.host || "internal"}${i.port ? `:${i.port}` : ""}${i.path || ""}`
    );
    const summary = `[${node["node-type"]}] ${node.name}: ${node.description} (Data: ${node.metadata.dataClassification}, Stack: ${node.metadata.techStack || "N/A"})`;
    const fileCount = Math.max(1, node.metadata.sourceFiles?.length || 1);

    const estimatedFullCodeTokens =
      typeof node.metadata.sourceTokenCount === "number"
        ? node.metadata.sourceTokenCount
        : fileCount * 1850;
    const catalogSummaryTokens = estimateTokens(summary + endpoints.join(","));

    return {
      nodeId: node["unique-id"],
      nodeType: node["node-type"],
      summary,
      dataClassification: node.metadata.dataClassification,
      endpoints,
      sourceFiles: node.metadata.sourceFiles || [],
      estimatedFullCodeTokens,
      catalogSummaryTokens,
      neighbors: Array.from(adjacency.get(node["unique-id"]) || [])
    };
  });
}
