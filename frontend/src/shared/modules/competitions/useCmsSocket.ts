"use client";

import { useEffect, useRef } from 'react';
import { SOCKET_URL } from "@/shared/lib/apiClient";

export interface UseCmsSocketHandlers {
  onCmsUpdated?: (payload: { timestamp: string }) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export function useCmsSocket(handlers: UseCmsSocketHandlers) {
  const socketRef = useRef<WebSocket | null>(null);

  // Keep handlers fresh
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const wsUrl = new URL('/ws', SOCKET_URL);
    wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(wsUrl.toString());
    
    socketRef.current = socket;

    socket.onopen = () => {
      handlersRef.current.onConnect?.();
    };

    socket.onclose = () => {
      handlersRef.current.onDisconnect?.();
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.event === 'cms:updated') {
          handlersRef.current.onCmsUpdated?.(data.data as { timestamp: string });
        }
      } catch (err) {
        console.error('[WebSocket] Message parsing error:', err);
      }
    };

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, []); // Only run once on mount

  return socketRef;
}
