export type ProjectStatus = 'generating' | 'completed' | 'failed';

export type AgentRole = 'user' | 'iris' | 'alex';

export type MessageStatus = 'queued' | 'thinking' | 'generating' | 'completed' | 'failed';

export interface Project {
  id: number;
  prompt: string;
  plan: string | null;
  code: string | null;
  status: ProjectStatus;
  visitor_id: string;
  created_at: string | null;
  updated_at?: string | null;
}

export interface ProjectMessage {
  id: number;
  project_id: number;
  role: AgentRole;
  content: string;
  status: MessageStatus;
  error: string | null;
  visitor_id: string;
  created_at: string | null;
}

export const AGENT_META: Record<AgentRole, { name: string; title: string; initial: string }> = {
  user: { name: '我', title: '', initial: '我' },
  iris: { name: 'Iris', title: '规划师', initial: 'I' },
  alex: { name: 'Alex', title: '工程师', initial: 'A' },
};

export const STATUS_META: Record<ProjectStatus, { label: string; tone: 'ok' | 'run' | 'fail' }> = {
  completed: { label: '已完成', tone: 'ok' },
  generating: { label: '生成中', tone: 'run' },
  failed: { label: '失败', tone: 'fail' },
};
