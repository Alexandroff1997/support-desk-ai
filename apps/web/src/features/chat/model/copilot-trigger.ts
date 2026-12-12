import type { Message } from '@support-desk/contracts';

export function findCopilotTrigger<T extends Pick<Message, 'authorRole'>>(messages: readonly T[]): T | undefined {
  const lastHumanMessage = messages.findLast(({ authorRole }) => authorRole === 'customer' || authorRole === 'agent');
  return lastHumanMessage?.authorRole === 'customer' ? lastHumanMessage : undefined;
}
