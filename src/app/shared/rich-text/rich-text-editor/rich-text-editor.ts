import {
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { Editor, Extension } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { EditorState } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { LayoutService } from '../../../core/services/layout.service';
import { FormatSheet } from '../format-sheet/format-sheet';
import { LinkDialog } from '../link-dialog/link-dialog';
import { QUICK_TOOL_IDS, Tool, ToolbarState, isToolDisabled } from '../rich-text-tools';

const EMPTY: ToolbarState = { active: {}, canUndo: false, canRedo: false, link: null };
const ALLOWED_SCHEMES = ['http', 'https', 'mailto', 'tel'];

/**
 * A notepad with a formatting bar (R44 AC3–AC4, design §22.4) — Tiptap (ProseMirror) under an Angular Material
 * toolbar. Headless on purpose: Tiptap draws no UI, so the bar is ordinary mat-icon-buttons in the app's theme.
 *
 * The parent owns the content and the saving:
 *   <app-rich-text-editor #editor (edited)="onEdit()" />   →   editor.setContent(html) / editor.getHTML()
 * `edited` fires on USER edits only (loading with setContent never does), so autosave can't loop.
 *
 * ViewEncapsulation.None: Tiptap builds the sheet's DOM itself, which Angular's scoped styles can't reach, so
 * every rule is namespaced under `.rte` instead.
 */
@Component({
  selector: 'app-rich-text-editor',
  standalone: false,
  templateUrl: './rich-text-editor.html',
  styleUrl: './rich-text-editor.scss',
  encapsulation: ViewEncapsulation.None,
})
export class RichTextEditor {
  private readonly dialog = inject(MatDialog);
  private readonly zone = inject(NgZone);
  private readonly sheet = inject(MatBottomSheet);
  /** v13.1 (R44 AC3): phone → short bar + More panel; laptop → the full bar. */
  protected readonly isMobile = inject(LayoutService).isMobile;

  readonly label = input('Note');
  readonly placeholder = input('Start typing…');
  readonly maxLength = input(20_000);
  /** User edited the content. */
  readonly edited = output<void>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private editor?: Editor;
  /** Content set before the editor exists (it is created after the first render). */
  private pending: string | null = null;

  protected readonly state = signal<ToolbarState>(EMPTY);
  protected readonly count = signal(0);
  protected readonly focused = signal(false);
  /** R44 AC4: the counter appears from 80% of the limit (16,000 of 20,000). */
  protected readonly showCount = computed(() => this.count() >= this.maxLength() * 0.8);

  protected readonly groups: Tool[][] = [
    [
      { id: 'undo', icon: 'undo', label: 'Undo', keys: 'Ctrl+Z', run: (c) => c.undo() },
      { id: 'redo', icon: 'redo', label: 'Redo', keys: 'Ctrl+Y', run: (c) => c.redo() },
    ],
    [
      { id: 'bold', icon: 'format_bold', label: 'Bold', keys: 'Ctrl+B', toggle: true, run: (c) => c.toggleBold() },
      { id: 'italic', icon: 'format_italic', label: 'Italic', keys: 'Ctrl+I', toggle: true, run: (c) => c.toggleItalic() },
      { id: 'underline', icon: 'format_underlined', label: 'Underline', keys: 'Ctrl+U', toggle: true, run: (c) => c.toggleUnderline() },
      { id: 'strike', icon: 'format_strikethrough', label: 'Strikethrough', toggle: true, run: (c) => c.toggleStrike() },
      { id: 'highlight', icon: 'ink_highlighter', label: 'Highlight', toggle: true, run: (c) => c.toggleHighlight() },
    ],
    [
      { id: 'h2', icon: 'format_h2', label: 'Heading', toggle: true, run: (c) => c.toggleHeading({ level: 2 }) },
      { id: 'h3', icon: 'format_h3', label: 'Small heading', toggle: true, run: (c) => c.toggleHeading({ level: 3 }) },
    ],
    [
      { id: 'bulletList', icon: 'format_list_bulleted', label: 'Bullet list', toggle: true, run: (c) => c.toggleBulletList() },
      { id: 'orderedList', icon: 'format_list_numbered', label: 'Numbered list', toggle: true, run: (c) => c.toggleOrderedList() },
      { id: 'taskList', icon: 'checklist', label: 'Checklist', toggle: true, run: (c) => c.toggleTaskList() },
    ],
    [
      { id: 'blockquote', icon: 'format_quote', label: 'Quote', toggle: true, run: (c) => c.toggleBlockquote() },
      { id: 'hr', icon: 'horizontal_rule', label: 'Divider', run: (c) => c.setHorizontalRule() },
      { id: 'link', icon: 'link', label: 'Link', keys: 'Ctrl+K', toggle: true, run: (c) => c },
      { id: 'clear', icon: 'format_clear', label: 'Clear formatting', run: (c) => c.unsetAllMarks().clearNodes() },
    ],
  ];

  /** v13.4 (UX-PLAN-004): names of the groups above, for screen readers (role="group"). */
  protected readonly groupLabels = ['History', 'Text', 'Headings', 'Lists', 'Insert'];

  /**
   * v13.4 (UX-PLAN-006, design §23.6): the laptop toolbar is ONE Tab stop — arrow keys / Home / End move between
   * the tools (roving tabindex). This is the tool that gets Tab; a disabled one falls back to Bold.
   */
  private readonly rovingId = signal('bold');

  protected tabIndexOf(tool: Tool): number {
    const current = this.groups.flat().find((t) => t.id === this.rovingId());
    const id = current && !this.isDisabled(current) ? current.id : 'bold';
    return tool.id === id ? 0 : -1;
  }

  protected onBarKey(event: KeyboardEvent): void {
    if (this.isMobile() || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const bar = event.currentTarget as HTMLElement;
    const buttons = Array.from(bar.querySelectorAll<HTMLButtonElement>('button.rte__btn:not([disabled])'));
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (i + step + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next].focus();
    this.rovingId.set(buttons[next].dataset['tool'] ?? 'bold');
  }

  /** v13.1: the phone bar's buttons, in QUICK_TOOL_IDS order. */
  protected readonly quick: Tool[] = QUICK_TOOL_IDS.map((id) => this.groups.flat().find((t) => t.id === id)!);

  constructor() {
    afterNextRender(() => this.create());
    inject(DestroyRef).onDestroy(() => {
      // Keep the last content: the parent may flush (autosave) AFTER this child is destroyed — Angular's
      // destroy order isn't something to rely on — and getHTML() then still returns the text.
      if (this.editor) this.pending = this.editor.isEmpty ? '' : this.editor.getHTML();
      this.editor?.destroy();
      this.editor = undefined;
    });
  }

  /** Replace the whole sheet (load / copy / clear). Not an edit: no `edited`, and Undo can't bring the old one back. */
  setContent(html: string): void {
    if (!this.editor) {
      this.pending = html;
      return;
    }
    this.editor.commands.setContent(html || '', { emitUpdate: false });
    // A fresh state = an empty undo history. Otherwise Ctrl+Z after switching month would restore the OTHER
    // month's text into this sheet — and autosave it there.
    const { doc, plugins, selection } = this.editor.state;
    this.editor.view.updateState(EditorState.create({ doc, plugins, selection }));
    this.refresh();
  }

  /** Current content as HTML; '' when the sheet is empty. */
  getHTML(): string {
    if (!this.editor) return this.pending ?? '';
    return this.editor.isEmpty ? '' : this.editor.getHTML();
  }

  isEmpty(): boolean {
    return this.editor ? this.editor.isEmpty : !this.pending;
  }

  focus(): void {
    this.editor?.commands.focus('end');
  }

  protected run(tool: Tool): void {
    if (!this.editor) return;
    this.rovingId.set(tool.id);
    if (tool.id === 'link') {
      this.openLink();
      return;
    }
    tool.run(this.editor.chain().focus()).run();
  }

  protected isDisabled(tool: Tool): boolean {
    return isToolDisabled(tool, this.state());
  }

  /** v13.1 phone: every option in a panel from the bottom; the picked one runs at the cursor (design §22.4). */
  protected openMore(): void {
    if (!this.editor) return;
    FormatSheet.open(this.sheet, { groups: this.groups, groupLabels: this.groupLabels, state: this.state() }).subscribe(
      (tool) => {
        if (tool) this.run(tool);
        else this.editor?.commands.focus(); // v13.4 (UX-PLAN-004): ✕ / Esc / backdrop → back to the text
      },
    );
  }

  /** Add a link (to the selection, or with its own text) or edit the one under the cursor. */
  protected openLink(): void {
    const editor = this.editor;
    if (!editor) return;
    const current = editor.isActive('link') ? (editor.getAttributes('link')['href'] as string) : null;
    const askText = !current && editor.state.selection.empty;
    LinkDialog.open(this.dialog, { href: current, askText }).subscribe((result) => {
      if (!result) {
        editor.commands.focus();
        return;
      }
      const chain = editor.chain().focus();
      if (current) {
        chain.extendMarkRange('link').setLink({ href: result.href }).run();
      } else if (askText) {
        chain
          .insertContent({ type: 'text', text: result.text ?? result.href, marks: [{ type: 'link', attrs: { href: result.href } }] })
          .unsetMark('link') // keep typing after the link as plain text
          .insertContent(' ')
          .run();
      } else {
        chain.setLink({ href: result.href }).run();
      }
    });
  }

  protected removeLink(): void {
    this.editor?.chain().focus().extendMarkRange('link').unsetLink().run();
  }

  private create(): void {
    // Ctrl/⌘+K opens the link dialog (Tiptap runs shortcuts outside Angular's zone → zone.run).
    const linkShortcut = Extension.create({
      name: 'linkShortcut',
      addKeyboardShortcuts: () => ({
        'Mod-k': () => {
          this.zone.run(() => this.openLink());
          return true;
        },
      }),
    });

    const initial = this.pending ?? '';
    this.editor = new Editor({
      element: this.host().nativeElement,
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
          code: false,
          codeBlock: false,
          link: {
            openOnClick: false, // a tap on a phone edits; the link bar has "Open"
            autolink: true,
            linkOnPaste: true,
            defaultProtocol: 'https',
            protocols: ['mailto', 'tel'],
            isAllowedUri: (url, ctx) => {
              const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
              return (!scheme || ALLOWED_SCHEMES.includes(scheme)) && ctx.defaultValidate(url);
            },
            HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
          },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Highlight,
        Placeholder.configure({ placeholder: () => this.placeholder() }),
        CharacterCount.configure({ limit: this.maxLength() }),
        linkShortcut,
      ],
      editorProps: {
        attributes: {
          class: 'rte__content',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': this.label(),
          spellcheck: 'true',
        },
      },
    });
    this.pending = null;
    this.setContent(initial);

    // Tiptap events fire outside Angular's zone; signals update the view either way, `edited` needs the zone.
    this.editor.on('transaction', () => this.refresh());
    this.editor.on('update', () => this.zone.run(() => this.edited.emit()));
    this.editor.on('focus', () => this.focused.set(true));
    this.editor.on('blur', () => this.focused.set(false));
  }

  private refresh(): void {
    const e = this.editor;
    if (!e) return;
    const active: Record<string, boolean> = {};
    for (const id of ['bold', 'italic', 'underline', 'strike', 'highlight', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'link']) {
      active[id] = e.isActive(id);
    }
    active['h2'] = e.isActive('heading', { level: 2 });
    active['h3'] = e.isActive('heading', { level: 3 });
    this.state.set({
      active,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      link: active['link'] ? ((e.getAttributes('link')['href'] as string | undefined) ?? null) : null,
    });
    this.count.set(e.storage.characterCount.characters());
  }
}
