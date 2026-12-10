import { ChainedCommands } from '@tiptap/core';

/** One formatting command (toolbar button / More-panel item). `icon` names are quoted so `npm run icons` finds them. */
export interface Tool {
  id: string;
  icon: string;
  label: string;
  keys?: string;
  /** Shows pressed (aria-pressed) while the cursor is in this format. */
  toggle?: boolean;
  run: (chain: ChainedCommands) => ChainedCommands;
}

export interface ToolbarState {
  active: Record<string, boolean>;
  canUndo: boolean;
  canRedo: boolean;
  /** Address of the link under the cursor, or null. */
  link: string | null;
}

/** v13.1 (R44 AC3): the phone bar shows only these, plus "More" (design §22.4). */
export const QUICK_TOOL_IDS = ['bold', 'italic', 'bulletList', 'taskList', 'link'] as const;

export function isToolDisabled(tool: Tool, state: ToolbarState): boolean {
  return (tool.id === 'undo' && !state.canUndo) || (tool.id === 'redo' && !state.canRedo);
}
