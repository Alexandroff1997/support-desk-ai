'use client';

import { socketEvents, type TicketSubscription } from '@support-desk/contracts';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { sessionExpiredEvent } from '../../../shared/api/browser-client';

type ServerEvents = {
  [socketEvents.ticketStatusChanged]: (event: unknown) => void;
  [socketEvents.ticketQueueChanged]: () => void;
  [socketEvents.messageCreated]: (message: unknown) => void;
  [socketEvents.draftUpdated]: (draft: unknown) => void;
};
type ClientEvents = { [socketEvents.subscribe]: (input: TicketSubscription, ack: (value: unknown) => void) => void };
type SessionSocket = Socket<ServerEvents, ClientEvents>;

const SocketContext = createContext<SessionSocket | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const [socket] = useState<SessionSocket>(() => io({
    autoConnect: false,
    forceNew: true,
    transports: ['websocket'],
    addTrailingSlash: false,
  }));

  useEffect(() => {
    const disconnect = () => { socket.disconnect(); };
    window.addEventListener(sessionExpiredEvent, disconnect);
    return () => {
      window.removeEventListener(sessionExpiredEvent, disconnect);
      disconnect();
    };
  }, [socket]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export function useSessionSocket() {
  const socket = useContext(SocketContext);
  if (!socket) throw new Error('A session socket requires SocketProvider');
  return socket;
}
