export const ticketPath = (id: string) => `/api/tickets/${encodeURIComponent(id)}` as const;
export const ticketMessagesPath = (id: string) => `${ticketPath(id)}/messages?limit=30` as const;
