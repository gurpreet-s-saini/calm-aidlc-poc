import fs from "fs";
import path from "path";
import { CalmArchitecture, CalmNode, CalmRelationship } from "../types/calm";

const CALM_SCHEMA_URL = "https://calm.finos.org/release/1.3/meta/calm.json";

function walkFiles(dir: string, exts: string[], out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "target") {
      walkFiles(full, exts, out);
    } else if (entry.isFile() && exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

export function discoverSpringBootToCalm(repoPath?: string): {
  architecture: CalmArchitecture;
  discoverySource: "live-repo-scan" | "petclinic-snapshot";
  scannedFileCount: number;
  repoLocation: string;
  discoveredEntities: string[];
  discoveredRepositories: string[];
} {
  const candidatePath =
    repoPath || process.env.SPRING_REPO_PATH || path.resolve(process.cwd(), "repos/spring-petclinic");

  if (fs.existsSync(path.join(candidatePath, "pom.xml"))) {
    return scanRealSpringRepo(candidatePath);
  }

  return {
    architecture: buildPetClinicBaselineSnapshot(),
    discoverySource: "petclinic-snapshot",
    scannedFileCount: 42,
    repoLocation: "fallback-snapshot",
    discoveredEntities: ["Owner", "Pet", "Visit", "Vet"],
    discoveredRepositories: ["OwnerRepository", "VetRepository"]
  };
}

function scanRealSpringRepo(repoDir: string): {
  architecture: CalmArchitecture;
  discoverySource: "live-repo-scan";
  scannedFileCount: number;
  repoLocation: string;
  discoveredEntities: string[];
  discoveredRepositories: string[];
} {
  const javaFiles = walkFiles(path.join(repoDir, "src/main/java"), [".java"]);
  const templateFiles = walkFiles(path.join(repoDir, "src/main/resources/templates"), [".html"]);
  const configFiles = walkFiles(path.join(repoDir, "src/main/resources"), [".properties", ".sql", ".yml"]);
  const pomPath = path.join(repoDir, "pom.xml");
  const pomContent = fs.readFileSync(pomPath, "utf-8");

  const springBootVersion =
    pomContent.match(/<spring-boot\.version>([\d.]+)<\/spring-boot\.version>/)?.[1] ||
    pomContent.match(/<parent>[\s\S]*?<version>([\d.]+)<\/version>/)?.[1] ||
    "3.4.x";

  const templateBytes = templateFiles.reduce((acc, f) => acc + fs.statSync(f).size, 0);

  const nodes: CalmNode[] = [
    {
      "unique-id": "petclinic-user",
      "node-type": "actor",
      name: "Clinic Staff & Pet Owners",
      description: "End users interacting with Spring PetClinic through a browser.",
      metadata: {
        owner: "product-team",
        dataClassification: "PUBLIC",
        criticality: "medium",
        discoveredFrom: "live-repo-scan"
      }
    },
    {
      "unique-id": "petclinic-web-ui",
      "node-type": "webclient",
      name: "PetClinic Thymeleaf Web UI",
      description: `Server-rendered Thymeleaf frontend (${templateFiles.length} HTML templates discovered).`,
      interfaces: [{ "unique-id": "ui-https", protocol: "https", port: 443, path: "/" }],
      metadata: {
        owner: "frontend-team",
        dataClassification: "PII",
        criticality: "high",
        techStack: "Spring MVC + Thymeleaf",
        sourceFiles: templateFiles.map((f) => path.relative(repoDir, f).replace(/\\/g, "/")),
        sourceTokenCount: Math.max(800, Math.ceil(templateBytes / 4)),
        discoveredFrom: "live-repo-scan"
      }
    }
  ];

  const relationships: CalmRelationship[] = [
    {
      "unique-id": "rel-user-to-ui",
      description: "Users browse PetClinic web interface over HTTPS.",
      protocol: "https",
      "relationship-type": { interacts: { actor: "petclinic-user", nodes: ["petclinic-web-ui"] } }
    }
  ];

  const controllerNodes: string[] = [];
  const discoveredEntities: string[] = [];
  const discoveredRepositories: string[] = [];
  let entityAndRepoBytes = 0;

  for (const file of javaFiles) {
    const content = fs.readFileSync(file, "utf-8");
    const relPath = path.relative(repoDir, file).replace(/\\/g, "/");
    const className = path.basename(file, ".java");

    if (/@Entity\b/.test(content)) {
      discoveredEntities.push(className);
      entityAndRepoBytes += Buffer.byteLength(content, "utf-8");
    }

    if (
      /extends\s+(?:JpaRepository|CrudRepository|Repository|PagingAndSortingRepository)\b/.test(content) ||
      /@Repository\b/.test(content)
    ) {
      discoveredRepositories.push(className);
      entityAndRepoBytes += Buffer.byteLength(content, "utf-8");
    }

    if (/@(RestController|Controller)\b/.test(content)) {
      const nodeId = className.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
      const routes = [
        ...content.matchAll(/@(?:Get|Post|Put|Delete|Request)Mapping\(\s*(?:value\s*=\s*)?\{?\s*["']([^"']+)["']/g)
      ].map((m) => m[1]);
      const uniqueRoutes = Array.from(new Set(routes));
      const hasPii = /Owner|Pet|Visit|Telephone|Address/i.test(className + content);

      const pkgDir = path.dirname(file);
      const pkgJavaFiles = fs
        .readdirSync(pkgDir)
        .filter((f) => f.endsWith(".java"))
        .map((f) => path.join(pkgDir, f));
      const pkgBytes = pkgJavaFiles.reduce((sum, f) => sum + fs.statSync(f).size, 0);

      nodes.push({
        "unique-id": nodeId,
        "node-type": "service",
        name: `Spring MVC ${className}`,
        description: `Live-discovered Spring Boot controller exposing ${uniqueRoutes.slice(0, 3).join(", ") || "/"} (${relPath}).`,
        interfaces: [
          {
            "unique-id": `${nodeId}-https`,
            protocol: "https",
            port: 8080,
            path: uniqueRoutes[0] || "/"
          }
        ],
        metadata: {
          owner: "petclinic-core-team",
          dataClassification: hasPii ? "PII" : "INTERNAL",
          criticality: hasPii ? "high" : "medium",
          techStack: `Spring Boot ${springBootVersion} / Java 17+`,
          sourceFiles: [relPath],
          sourceTokenCount: Math.max(600, Math.ceil(pkgBytes / 4)),
          discoveredFrom: "live-repo-scan"
        }
      });

      controllerNodes.push(nodeId);
      relationships.push({
        "unique-id": `rel-ui-to-${nodeId}`,
        description: `Web UI routes user actions to ${className}.`,
        protocol: "https",
        "relationship-type": {
          connects: {
            source: { node: "petclinic-web-ui" },
            destination: { node: nodeId }
          }
        }
      });
    }
  }

  const dbEngine = pomContent.includes("postgresql")
    ? "PostgreSQL / H2"
    : pomContent.includes("mysql")
    ? "MySQL / H2"
    : "H2 Embedded";

  const configBytes =
    configFiles.reduce((acc, f) => acc + fs.statSync(f).size, 0) + Buffer.byteLength(pomContent, "utf-8");

  nodes.push({
    "unique-id": "petclinic-db",
    "node-type": "database",
    name: `PetClinic Relational Database (${dbEngine})`,
    description: `JPA-managed relational store backing entities [${discoveredEntities.join(", ") || "Owner, Pet, Visit, Vet"}] via [${discoveredRepositories.join(", ") || "Spring Data Repositories"}].`,
    interfaces: [{ "unique-id": "db-jdbc", protocol: "jdbc-tls", port: 5432 }],
    metadata: {
      owner: "data-platform-team",
      dataClassification: "PII",
      criticality: "critical",
      techStack: dbEngine,
      sourceFiles: [
        "pom.xml",
        ...configFiles.slice(0, 4).map((f) => path.relative(repoDir, f).replace(/\\/g, "/"))
      ],
      sourceTokenCount: Math.max(1200, Math.ceil((configBytes + entityAndRepoBytes) / 4)),
      discoveredFrom: "live-repo-scan"
    }
  });

  for (const ctrlId of controllerNodes) {
    if (!ctrlId.includes("crash") && !ctrlId.includes("welcome")) {
      relationships.push({
        "unique-id": `rel-${ctrlId}-to-db`,
        description: `${ctrlId} reads/writes domain entities via Spring Data JPA.`,
        protocol: "jdbc-tls",
        "relationship-type": {
          connects: { source: { node: ctrlId }, destination: { node: "petclinic-db" } }
        }
      });
    }
  }

  const totalScanned = javaFiles.length + templateFiles.length + configFiles.length + 1;

  return {
    discoverySource: "live-repo-scan",
    scannedFileCount: totalScanned,
    repoLocation: path.relative(process.cwd(), repoDir).replace(/\\/g, "/") || repoDir,
    discoveredEntities,
    discoveredRepositories,
    architecture: {
      $schema: CALM_SCHEMA_URL,
      "unique-id": "spring-petclinic",
      name: "Spring PetClinic (Live Brownfield Repo Scan)",
      description: `Automatically discovered from ${totalScanned} files in ${path.basename(repoDir)} and mapped into FINOS CALM 1.3.`,
      metadata: {
        domain: "veterinary-care",
        repo: "https://github.com/spring-projects/spring-petclinic",
        springBootVersion,
        entities: discoveredEntities,
        repositories: discoveredRepositories
      },
      nodes,
      relationships
    }
  };
}

function buildPetClinicBaselineSnapshot(): CalmArchitecture {
  return {
    $schema: CALM_SCHEMA_URL,
    "unique-id": "spring-petclinic",
    name: "Spring PetClinic (Brownfield Baseline)",
    description: "Legacy Spring Boot monolith (spring-projects/spring-petclinic) modeled in FINOS CALM 1.3.",
    metadata: { domain: "veterinary-care", repo: "https://github.com/spring-projects/spring-petclinic" },
    nodes: [
      {
        "unique-id": "petclinic-user",
        "node-type": "actor",
        name: "Clinic Staff & Pet Owners",
        description: "Clinic receptionists, veterinarians, and pet owners accessing the portal.",
        metadata: { owner: "product-team", dataClassification: "PUBLIC", criticality: "medium", discoveredFrom: "petclinic-snapshot" }
      },
      {
        "unique-id": "petclinic-web-ui",
        "node-type": "webclient",
        name: "PetClinic Thymeleaf Web UI",
        description: "Server-side rendered Thymeleaf templates for managing owners, pets, visits, and vets.",
        interfaces: [{ "unique-id": "ui-https", protocol: "https", port: 443, path: "/" }],
        metadata: {
          owner: "frontend-team",
          dataClassification: "PII",
          criticality: "high",
          techStack: "Spring MVC + Thymeleaf",
          sourceFiles: ["src/main/resources/templates/fragments/layout.html"],
          discoveredFrom: "petclinic-snapshot"
        }
      },
      {
        "unique-id": "owner-controller",
        "node-type": "service",
        name: "Owner & Pet Management Service",
        description: "Handles CRUD operations for pet owners and pets via OwnerController & PetController.",
        interfaces: [{ "unique-id": "owner-api", protocol: "https", port: 8080, path: "/owners" }],
        metadata: {
          owner: "petclinic-core-team",
          dataClassification: "PII",
          criticality: "high",
          techStack: "Spring Boot 3 / Java 17+",
          sourceFiles: ["src/main/java/org/springframework/samples/petclinic/owner/OwnerController.java"],
          discoveredFrom: "petclinic-snapshot"
        }
      },
      {
        "unique-id": "visit-controller",
        "node-type": "service",
        name: "Appointment & Visit Service",
        description: "Manages veterinary visit history and scheduling records for pets.",
        interfaces: [{ "unique-id": "visit-api", protocol: "https", port: 8080, path: "/owners/{ownerId}/pets/{petId}/visits" }],
        metadata: {
          owner: "petclinic-core-team",
          dataClassification: "PII",
          criticality: "high",
          techStack: "Spring Boot 3 / Java 17+",
          sourceFiles: ["src/main/java/org/springframework/samples/petclinic/owner/VisitController.java"],
          discoveredFrom: "petclinic-snapshot"
        }
      },
      {
        "unique-id": "petclinic-db",
        "node-type": "database",
        name: "PetClinic Relational Database (H2 / PostgreSQL)",
        description: "Primary relational store holding owners, pets, visits, and vets tables.",
        interfaces: [{ "unique-id": "db-jdbc", protocol: "jdbc-tls", port: 5432 }],
        metadata: {
          owner: "data-platform-team",
          dataClassification: "PII",
          criticality: "critical",
          techStack: "H2 / PostgreSQL",
          sourceFiles: ["src/main/resources/application.properties"],
          discoveredFrom: "petclinic-snapshot"
        }
      }
    ],
    relationships: [
      {
        "unique-id": "rel-user-ui",
        description: "Users interact with the PetClinic web application over HTTPS.",
        protocol: "https",
        "relationship-type": { interacts: { actor: "petclinic-user", nodes: ["petclinic-web-ui"] } }
      },
      {
        "unique-id": "rel-ui-owner",
        description: "Web UI sends owner requests to OwnerController.",
        protocol: "https",
        "relationship-type": { connects: { source: { node: "petclinic-web-ui" }, destination: { node: "owner-controller" } } }
      },
      {
        "unique-id": "rel-ui-visit",
        description: "Web UI books visits via VisitController.",
        protocol: "https",
        "relationship-type": { connects: { source: { node: "petclinic-web-ui" }, destination: { node: "visit-controller" } } }
      },
      {
        "unique-id": "rel-owner-db",
        description: "OwnerController persists Owner and Pet PII via Spring Data JPA.",
        protocol: "jdbc-tls",
        "relationship-type": { connects: { source: { node: "owner-controller" }, destination: { node: "petclinic-db" } } }
      },
      {
        "unique-id": "rel-visit-db",
        description: "VisitController persists visit schedules via Spring Data JPA.",
        protocol: "jdbc-tls",
        "relationship-type": { connects: { source: { node: "visit-controller" }, destination: { node: "petclinic-db" } } }
      }
    ]
  };
}
