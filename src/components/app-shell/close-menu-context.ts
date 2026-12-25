import { createContext } from 'react';

// How a link in the sidebar closes the menu of small screens. Context, because the links are rendered by the server
// and arrive as children of the frame that owns the state. Outside a frame there is no menu, so nothing to close.
export const CloseMenuContext = createContext<() => void>(() => undefined);
