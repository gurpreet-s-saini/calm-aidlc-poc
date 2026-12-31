import {
  CalmArchitecture,
  CalmNode,
  CalmRelationship,
  OrchestratorRequest,
  OrchestratorResponse
} from "../types/calm";
import { buildContextCatalog } from "../catalog/contextCatalog";
import { embedHierarchyControlsIntoCalm, resolveDownstreamPolicy } from "../governance/hierarchyEngine";
import { validateAgainstStandardsAndRules } from "../governance/standardsValidator";
import { buildTokenBudgetedContext } from "./tokenManager";

export class CalmOrchestrator {
  async orchestrateFeature(
    baselineArch: CalmArchitecture,
    req: OrchestratorRequest
  ): Promise<OrchestratorResponse> {
    const tokenBudget = req.tokenBudget ?? 1600;
    const newServiceId = "ai-chatbot-service";

    const catalog = buildContextCatalog(baselineArch);

    const attemptedOverride = req.simulateNonCompliant
      ? { requirePiiRedactionForAi: false, requiredProtocol: "http" }
      : undefined;

    const policyPacket = resolveDownstreamPolicy(baselineArch, newServiceId, attemptedOverride);

    const scoped = buildTokenBudgetedContext(
      catalog,
      req.targetNodeIds,
      policyPacket,
      req.featureGoal,
      tokenBudget
    );

    let mode: "live-llm" | "deterministic-calm-engine" = "deterministic-calm-engine";
    let proposed = generateDeterministicChatbotProposal(Boolean(req.simulateNonCompliant));

    if (process.env.LLM_API_KEY && !req.simulateNonCompliant) {
      const llmProposal = await tryCallExternalLlm(scoped.assembledPrompt);
      if (llmProposal) {
        proposed = llmProposal;
        mode = "live-llm";
      }
    }

    const mergedRaw: CalmArchitecture = {
      ...baselineArch,
      nodes: [...baselineArch.nodes, ...proposed.addedNodes],
      relationships: [...baselineArch.relationships, ...proposed.addedRelationships]
    };

    const mergedArchitecture = embedHierarchyControlsIntoCalm(mergedRaw, policyPacket);
    const validationReport = validateAgainstStandardsAndRules(mergedArchitecture, policyPacket);

    return {
      mode,
      featureName: req.featureName,
      tokenTelemetry: {
        naiveFullRepoTokens: scoped.naiveFullRepoTokens,
        calmScopedPromptTokens: scoped.calmScopedPromptTokens,
        tokensSaved: scoped.tokensSaved,
        savingsPercent: scoped.savingsPercent,
        tokenBudget,
        withinBudget: scoped.withinBudget,
        includedNodeIds: scoped.includedEntries.map((e) => e.nodeId),
        prunedNodeIds: scoped.prunedNodeIds
      },
      downstreamPolicyPacket: policyPacket,
      assembledPromptPreview: scoped.assembledPrompt,
      proposedCalmDiff: {
        addedNodes: proposed.addedNodes,
        addedRelationships: proposed.addedRelationships
      },
      mergedArchitecture,
      validationReport,
      springBootImplementationPlan: proposed.springBootPlan
    };
  }
}

async function tryCallExternalLlm(prompt: string): Promise<{
  addedNodes: CalmNode[];
  addedRelationships: CalmRelationship[];
  springBootPlan: OrchestratorResponse["springBootImplementationPlan"];
} | null> {
  try {
    const endpoint = process.env.LLM_BASE_URL || "https://api.openai.com/v1/chat/completions";
    const model = process.env.LLM_MODEL || "gpt-4o-mini";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.LLM_API_KEY}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a FINOS CALM 1.3 architect. Output strict JSON with keys: addedNodes, addedRelationships, springBootPlan."
          },
          { role: "user", content: prompt }
        ]
      })
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    return content ? JSON.parse(content) : null;
  } catch {
    return null;
  }
}

function generateDeterministicChatbotProposal(nonCompliant: boolean): {
  addedNodes: CalmNode[];
  addedRelationships: CalmRelationship[];
  springBootPlan: OrchestratorResponse["springBootImplementationPlan"];
} {
  const protocol = nonCompliant ? "http" : "https";
  const endpointPath = nonCompliant ? "/chat" : "/api/v1/chatbot/query";

  const addedNodes: CalmNode[] = [
    {
      "unique-id": "ai-chatbot-widget",
      "node-type": "webclient",
      name: "PetCare AI Chat Widget",
      description: "Lightweight JS chat widget embedded into PetClinic Thymeleaf layout for visit & pet care Q&A.",
      interfaces: [{ "unique-id": "chat-widget-ui", protocol, path: "/chat-widget" }],
      metadata: {
        owner: "frontend-team",
        dataClassification: "PII",
        criticality: "medium",
        techStack: "Vanilla JS + Fetch API",
        discoveredFrom: "calm-diff-proposal"
      }
    },
    {
      "unique-id": "ai-chatbot-service",
      "node-type": "service",
      name: "PetCare AI Chatbot Orchestration Service",
      description: "Spring Boot REST controller that enforces PII redaction, vet triage disclaimers, and rate limits before invoking the LLM.",
      interfaces: [{ "unique-id": "chat-api", protocol, port: 8080, path: endpointPath }],
      controls: nonCompliant
        ? {}
        : {
            compliance: {
              description: "Inherited Enterprise PII redaction & Vet triage disclaimer controls.",
              requirements: [
                {
                  "requirement-url": "https://calm.finos.org/release/1.3/meta/control-requirement.json",
                  config: {
                    "control-id": "ENT-DATA-002",
                    name: "PII Redaction Gate",
                    description: "Strips owner phone, address, and full name prior to LLM egress.",
                    piiRedactionEnabled: true
                  }
                },
                {
                  "requirement-url": "https://calm.finos.org/release/1.3/meta/control-requirement.json",
                  config: {
                    "control-id": "DOM-VET-001",
                    name: "Veterinary Non-Diagnostic Disclaimer",
                    description: "Appends non-diagnostic disclaimer to every AI response.",
                    requireAiDisclaimer: true
                  }
                }
              ]
            }
          },
      metadata: {
        owner: "ai-platform-team",
        dataClassification: "PII",
        criticality: "high",
        techStack: "Spring Boot 3 / Spring AI / Java 17+",
        discoveredFrom: "calm-diff-proposal"
      }
    },
    {
      "unique-id": "llm-gateway-provider",
      "node-type": "system",
      name: "Enterprise Managed LLM Gateway",
      description: "Approved external LLM endpoint (Bedrock / Vertex / OpenAI) accessed only via TLS 1.3.",
      interfaces: [{ "unique-id": "llm-https", protocol, port: 443, path: "/v1/completions" }],
      metadata: {
        owner: "ai-platform-team",
        dataClassification: "INTERNAL",
        criticality: "high",
        category: "llm-provider",
        techStack: "Managed LLM API",
        discoveredFrom: "calm-diff-proposal"
      }
    }
  ];

  const addedRelationships: CalmRelationship[] = [
    {
      "unique-id": "rel-widget-to-chat-service",
      description: "Chat widget submits user questions to Spring Boot Chatbot API.",
      protocol,
      "relationship-type": {
        connects: { source: { node: "ai-chatbot-widget" }, destination: { node: "ai-chatbot-service" } }
      }
    },
    {
      "unique-id": "rel-chat-service-to-visit",
      description: "Chatbot fetches read-only visit context from legacy VisitController.",
      protocol,
      "relationship-type": {
        connects: { source: { node: "ai-chatbot-service" }, destination: { node: "visit-controller" } }
      }
    },
    {
      "unique-id": "rel-chat-service-to-llm",
      description: "Chatbot sends PII-redacted prompt + CALM policy instructions to LLM Gateway.",
      protocol,
      "relationship-type": {
        connects: { source: { node: "ai-chatbot-service" }, destination: { node: "llm-gateway-provider" } }
      }
    }
  ];

  if (nonCompliant) {
    addedRelationships.push({
      "unique-id": "rel-bad-widget-to-db",
      description: "ANTI-PATTERN: Chat widget queries PetClinic DB directly.",
      protocol: "http",
      "relationship-type": {
        connects: { source: { node: "ai-chatbot-widget" }, destination: { node: "petclinic-db" } }
      }
    });
  }

  const springBootPlan = [
    {
      file: "src/main/java/org/springframework/samples/petclinic/chatbot/PiiRedactionFilter.java",
      purpose: "Enforces ENT-DATA-002 by scrubbing phone numbers, emails, and street addresses before LLM calls.",
      enforcedRules: ["ENT-DATA-002"],
      codeSnippet: `public String redact(String raw) {\n  return raw.replaceAll("\\\\b\\\\d{3}[-.]?\\\\d{3}[-.]?\\\\d{4}\\\\b", "[REDACTED_PHONE]")\n            .replaceAll("[\\\\w.-]+@[\\\\w.-]+\\\\.[a-zA-Z]{2,}", "[REDACTED_EMAIL]");\n}`
    },
    {
      file: "src/main/java/org/springframework/samples/petclinic/chatbot/ChatbotController.java",
      purpose: "Exposes versioned /api/v1/chatbot/query (SYS-PET-001), enforces rate limits (NODE-CHAT-001), and appends vet disclaimer (DOM-VET-001).",
      enforcedRules: ["SYS-PET-001", "ENT-SEC-001", "DOM-VET-001", "NODE-CHAT-001"],
      codeSnippet: `@RestController\n@RequestMapping("/api/v1/chatbot")\npublic class ChatbotController {\n  @PostMapping("/query")\n  public ChatResponse ask(@RequestBody ChatRequest req) {\n    String safePrompt = piiFilter.redact(req.message());\n    String reply = llmGateway.complete(safePrompt, 1500);\n    return new ChatResponse(reply + "\\n\\n[Disclaimer: Informational only, not veterinary medical advice.]");\n  }\n}`
    },
    {
      file: "src/main/resources/templates/fragments/layout.html",
      purpose: "Embeds the non-intrusive floating PetCare AI Chat Widget without breaking existing Thymeleaf views.",
      enforcedRules: ["SYS-PET-001", "ENT-ARCH-003"],
      codeSnippet: `<script src="/resources/js/petcare-chatbot-widget.js" defer></script>`
    }
  ];

  return { addedNodes, addedRelationships, springBootPlan };
}
