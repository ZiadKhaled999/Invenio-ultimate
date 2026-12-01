import React, { createContext, useContext } from 'react';
import type { DocsDocId } from './docsContent.js';

interface DocsNavContextValue {
  openDocs: (doc: DocsDocId) => void;
}

export const DocsNavContext = createContext<DocsNavContextValue>({
  openDocs: () => {},
});

export function useDocsNav(): DocsNavContextValue {
  return useContext(DocsNavContext);
}
