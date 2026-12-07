import { createContext } from 'react';
export const InteractiveAnswerContext = createContext<{
  conversation: string;
  message: string;
  settled: boolean;
  sourceLines?: Record<number, number>;
} | null>(null);
