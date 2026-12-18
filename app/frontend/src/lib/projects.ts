import { client } from '@/lib/api';
import { getVisitorId } from '@/lib/visitor';
import type { AgentRole, MessageStatus, Project, ProjectMessage, ProjectStatus } from '@/lib/types';

type ListResponse<T> = { items: T[]; total: number; skip: number; limit: number };

const PROJECT_FIELDS = [
  'id',
  'prompt',
  'plan',
  'code',
  'status',
  'visitor_id',
  'created_at',
  'updated_at',
];

const MESSAGE_FIELDS = [
  'id',
  'project_id',
  'role',
  'content',
  'status',
  'error',
  'visitor_id',
  'created_at',
];

export function visitorId(): string {
  return getVisitorId();
}

export async function listProjects(limit = 60): Promise<Project[]> {
  const response = await client.entities.projects.query<Project[] | ListResponse<Project>>({
    query: { visitor_id: visitorId() },
    sort: '-created_at',
    limit,
    fields: PROJECT_FIELDS,
  });
  const payload = response.data as unknown;
  if (Array.isArray(payload)) return payload as Project[];
  return (payload as ListResponse<Project>)?.items ?? [];
}

export async function getProject(id: number): Promise<Project | null> {
  try {
    const response = await client.entities.projects.get<Project>({
      id: String(id),
      fields: PROJECT_FIELDS,
    });
    const project = response.data as Project | undefined;
    if (!project || project.visitor_id !== visitorId()) return null;
    return project;
  } catch {
    return null;
  }
}

export async function createProject(prompt: string): Promise<Project> {
  const response = await client.entities.projects.create<Project>({
    data: {
      prompt,
      plan: null,
      code: null,
      status: 'generating' satisfies ProjectStatus,
      visitor_id: visitorId(),
    },
  });
  return response.data as Project;
}

export async function updateProject(
  id: number,
  patch: { plan?: string | null; code?: string | null; status?: ProjectStatus },
): Promise<Project | null> {
  const response = await client.entities.projects.update<Project>({
    id: String(id),
    data: { ...patch },
  });
  return (response.data as Project) ?? null;
}

export async function listMessages(projectId: number): Promise<ProjectMessage[]> {
  const response = await client.entities.project_messages.query<
    ProjectMessage[] | ListResponse<ProjectMessage>
  >({
    query: { project_id: projectId, visitor_id: visitorId() },
    sort: 'created_at',
    limit: 200,
    fields: MESSAGE_FIELDS,
  });
  const payload = response.data as unknown;
  if (Array.isArray(payload)) return payload as ProjectMessage[];
  return (payload as ListResponse<ProjectMessage>)?.items ?? [];
}

export async function createMessage(input: {
  projectId: number;
  role: AgentRole;
  content: string;
  status: MessageStatus;
  error?: string | null;
}): Promise<ProjectMessage> {
  const response = await client.entities.project_messages.create<ProjectMessage>({
    data: {
      project_id: input.projectId,
      role: input.role,
      content: input.content,
      status: input.status,
      error: input.error ?? null,
      visitor_id: visitorId(),
    },
  });
  return response.data as ProjectMessage;
}

export async function updateMessage(
  id: number,
  patch: { content?: string; status?: MessageStatus; error?: string | null },
): Promise<ProjectMessage | null> {
  const response = await client.entities.project_messages.update<ProjectMessage>({
    id: String(id),
    data: { ...patch },
  });
  return (response.data as ProjectMessage) ?? null;
}
