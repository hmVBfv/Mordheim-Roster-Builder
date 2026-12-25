/* The page a section already links: a rules table inside it does not link it a second time (#277). */
import { createContext } from 'react';

export const LinkedAbove = createContext<string | undefined>(undefined);
