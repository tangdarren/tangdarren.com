/** Technologies and credentials grouped for the homepage Toolkit section. */

export type SkillItem =
  | string
  | {
      name: string;
      href: string;
    };

export function skillLabel(item: SkillItem) {
  return typeof item === 'string' ? item : item.name;
}

export const SKILL_GROUPS = [
  {
    label: 'Languages',
    items: ['Java', 'Python', 'C', 'JavaScript', 'TypeScript', 'Dart', 'HTML', 'CSS', 'SQL'] as const satisfies readonly SkillItem[],
  },
  {
    label: 'Full Stack & DevOps',
    items: ['React', 'Node.js', 'FastAPI', 'Spring Boot', 'PostgreSQL', 'REST APIs', 'Docker', 'Azure DevOps', 'CI/CD', 'Git', 'Linux'] as const satisfies readonly SkillItem[],
  },
  {
    label: 'AI & Data',
    items: ['OpenAI', 'PyTorch', 'Pandas', 'NumPy', 'LangChain', 'RAG', 'MCP', 'Salesforce Agentforce', 'Microsoft Copilot Studio', 'Claude Code', 'Codex', 'Cursor'] as const satisfies readonly SkillItem[],
  },
  {
    label: 'Certifications',
    items: [
      {
        name: 'Claude Code in Action',
        href: 'https://academy.claude.com/verify/75d0b09a2f2df10484bf73be8a354b83',
      },
      {
        name: 'Model Context Protocol: Advanced topics',
        href: 'https://academy.claude.com/verify/6fb344f2d89129b062edf2e450c8058c',
      },
      {
        name: 'Building with the Claude API',
        href: 'https://academy.claude.com/verify/2ed520d5e4e5019e64a6bde052a0028d',
      },
    ] as const satisfies readonly SkillItem[],
  },
] as const;
