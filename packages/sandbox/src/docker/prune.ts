import { dockerEndpoint, DockerEngine } from "./engine";

type Env = Record<string, string | undefined>;

export interface DockerPruneResult {
  containersDeleted: number;
  imagesDeleted: number;
  volumesDeleted: number;
  reclaimedBytes: number;
}

interface ContainersPruneResponse {
  ContainersDeleted?: string[] | null;
  SpaceReclaimed?: number;
}

interface ImagesPruneResponse {
  ImagesDeleted?: unknown[] | null;
  SpaceReclaimed?: number;
}

interface BuildPruneResponse {
  SpaceReclaimed?: number;
}

interface VolumesPruneResponse {
  VolumesDeleted?: string[] | null;
  SpaceReclaimed?: number;
}

function nonNegativeInt(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

/**
 * Prunes stopped containers, dangling images, build cache, and unused anonymous volumes.
 * Never passes `all=true` to `/volumes/prune`, so named volumes such as Postgres data stay untouched.
 */
export async function runDockerPrune(engine: DockerEngine): Promise<DockerPruneResult> {
  const containers = await engine.json<ContainersPruneResponse>("POST", "/containers/prune");
  const images = await engine.json<ImagesPruneResponse>("POST", "/images/prune", {
    query: { filters: JSON.stringify({ dangling: ["true"] }) },
  });
  const build = await engine.json<BuildPruneResponse>("POST", "/build/prune");
  const volumes = await engine.json<VolumesPruneResponse>("POST", "/volumes/prune");
  return {
    containersDeleted: containers.ContainersDeleted?.length ?? 0,
    imagesDeleted: images.ImagesDeleted?.length ?? 0,
    volumesDeleted: volumes.VolumesDeleted?.length ?? 0,
    reclaimedBytes:
      nonNegativeInt(containers.SpaceReclaimed) +
      nonNegativeInt(images.SpaceReclaimed) +
      nonNegativeInt(build.SpaceReclaimed) +
      nonNegativeInt(volumes.SpaceReclaimed),
  };
}

export function pruneDocker(env: Env): Promise<DockerPruneResult> {
  return runDockerPrune(new DockerEngine(dockerEndpoint(env)));
}
