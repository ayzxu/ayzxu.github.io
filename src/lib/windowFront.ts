/* windowFront — whether the window something's in is the one in front. Most
   things needn't care; the campus, which draws a world sixty times a second, does. */

import { createContext } from 'react';

export const WindowFront = createContext(true);
