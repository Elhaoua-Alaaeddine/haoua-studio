import {
  BUILT_IN_VARIABLES,
  COLOUR_ROLES,
  type DirectionOverride,
  linkProblem,
  parseRole,
  resolveColour,
  roleColour,
  type TextDirection,
} from '@haoua/course-format';
import { type Editor, useEditorState } from '@tiptap/react';
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  BracesIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  PaintbrushIcon,
  UnderlineIcon,
} from 'lucide-react';
import { Popover } from 'radix-ui';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { ROLE_NAMES } from '../components/ColourRoleField';
import { skipTips } from '../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Message, WithTip } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { useEditor } from '../editor/editor-context';
import { variableLabel } from '../editor/variables';
import { FontMenu } from '../fonts/FontMenu';
import { t } from '../i18n';
import { cn } from '../lib/utils';
import { EDIT_LINK_EVENT } from './extensions';

const SIZES = [12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 48, 56, 64, 72, 96];

interface ToggleProps {
  label: string;
  hint: string;
  pressed: boolean;
  onPress(): void;
  children: ReactNode;
}

function Toggle({ label, hint, pressed, onPress, children }: ToggleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={hint}
      // Keep the text selection: the editor must not lose focus to the toolbar.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4',
        pressed && 'bg-accent text-primary ring-1 ring-primary/40',
      )}
    >
      {children}
    </button>
  );
}

/**
 * Formatting for the text box being edited: bold, italic, underline, size, colour,
 * alignment, lists and paragraph direction. The paragraph direction buttons say which
 * Windows shortcut does the same.
 */
interface TextToolbarProps {
  editor: Editor;
  /** The text box's own direction for this language; null follows the course. */
  boxDirection: DirectionOverride | null;
  courseDirection: TextDirection;
  onBoxDirection(direction: DirectionOverride | null): void;
}

export function TextToolbar({
  editor,
  boxDirection,
  courseDirection,
  onBoxDirection,
}: TextToolbarProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      align: (['start', 'center', 'end', 'justify'] as const).find((a) =>
        e.isActive({ textAlign: a }),
      ),
      dir: (e.getAttributes('paragraph').dir as string | null) ?? null,
      link: (e.getAttributes('link').href as string | undefined) ?? '',
      hasSelection: !e.state.selection.empty,
      size: (e.getAttributes('textStyle').fontSize as string | undefined) ?? '',
      color: (e.getAttributes('textStyle').color as string | undefined) ?? '',
      font: (e.getAttributes('textStyle').fontFamily as string | undefined) ?? '',
    }),
  });
  const chain = () => editor.chain().focus();
  const { current, details, textLanguage } = useEditor();
  /** Score and progress read as percentages; other numbers as plain numbers. */
  const insertVariable = (variableId: string, format: 'number' | 'percent' | null) =>
    chain().insertContent({ type: 'variable', attrs: { variableId, format } }).run();

  return (
    <div
      role="toolbar"
      aria-label={t('text.toolbar')}
      className="flex shrink-0 flex-wrap items-center gap-1 border-b bg-background px-2 py-1"
    >
      <Toggle
        label={t('text.bold')}
        hint={t('text.boldHint')}
        pressed={state.bold}
        onPress={() => chain().toggleBold().run()}
      >
        <BoldIcon aria-hidden="true" />
      </Toggle>
      <Toggle
        label={t('text.italic')}
        hint={t('text.italicHint')}
        pressed={state.italic}
        onPress={() => chain().toggleItalic().run()}
      >
        <ItalicIcon aria-hidden="true" />
      </Toggle>
      <Toggle
        label={t('text.underline')}
        hint={t('text.underlineHint')}
        pressed={state.underline}
        onPress={() => chain().toggleUnderline().run()}
      >
        <UnderlineIcon aria-hidden="true" />
      </Toggle>
      <LinkMenu editor={editor} href={state.link} hasSelection={state.hasSelection} />
      <TextPainter editor={editor} />
      <span className="mx-1 h-5 w-px bg-border" />
      <select
        aria-label={t('text.size')}
        title={t('text.size')}
        value={state.size}
        onChange={(event) => {
          const value = event.target.value;
          if (value) chain().setFontSize(value).run();
          else chain().unsetFontSize().run();
        }}
        className="h-8 rounded-md border bg-background px-1 text-sm"
      >
        <option value="">{t('text.sizeDefault')}</option>
        {SIZES.map((size) => (
          <option key={size} value={`${size}px`}>
            {size}
          </option>
        ))}
      </select>
      {/* Stage AQ: the selected text's own font, for the language being edited only. */}
      <FontMenu
        language={textLanguage}
        value={state.font}
        none={t('text.fontDefault')}
        aria-label={t('text.font')}
        title={t('text.fontHint')}
        className="max-w-44"
        onChange={(family) =>
          family ? chain().setFontFamily(family).run() : chain().unsetFontFamily().run()
        }
      />
      <TextColourMenu
        value={state.color}
        onPick={(colour) =>
          colour === null ? chain().unsetColor().run() : chain().setColor(colour).run()
        }
      />
      <span className="mx-1 h-5 w-px bg-border" />
      {(
        [
          ['start', 'text.alignStart', AlignLeftIcon],
          ['center', 'text.alignCenter', AlignCenterIcon],
          ['end', 'text.alignEnd', AlignRightIcon],
          ['justify', 'text.alignJustify', AlignJustifyIcon],
        ] as const
      ).map(([alignment, key, Icon]) => (
        <Toggle
          key={alignment}
          label={t(key)}
          hint={t(key)}
          pressed={state.align === alignment}
          onPress={() =>
            state.align === alignment
              ? chain().unsetTextAlign().run()
              : chain().setTextAlign(alignment).run()
          }
        >
          <Icon aria-hidden="true" />
        </Toggle>
      ))}
      <span className="mx-1 h-5 w-px bg-border" />
      <Toggle
        label={t('text.bullets')}
        hint={t('text.bullets')}
        pressed={state.bullet}
        onPress={() => chain().toggleBulletList().run()}
      >
        <ListIcon aria-hidden="true" />
      </Toggle>
      <Toggle
        label={t('text.numbers')}
        hint={t('text.numbers')}
        pressed={state.ordered}
        onPress={() => chain().toggleOrderedList().run()}
      >
        <ListOrderedIcon aria-hidden="true" />
      </Toggle>
      <span className="mx-1 h-5 w-px bg-border" />
      <NativeSelect
        aria-label={t('text.boxDirection')}
        title={t('text.boxDirectionHint')}
        value={boxDirection ?? ''}
        onChange={(event) =>
          onBoxDirection((event.target.value || null) as DirectionOverride | null)
        }
      >
        <option value="">
          {t('text.boxDirectionCourse', {
            direction: t(courseDirection === 'rtl' ? 'direction.rtl' : 'direction.ltr'),
          })}
        </option>
        <option value="auto">{t('direction.auto')}</option>
        <option value="ltr">{t('direction.ltr')}</option>
        <option value="rtl">{t('direction.rtl')}</option>
      </NativeSelect>
      <span className="mx-1 h-5 w-px bg-border" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            title={t('text.insertVariableHint')}
            onMouseDown={(event) => event.preventDefault()}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4"
          >
            <BracesIcon aria-hidden="true" />
            {t('text.insertVariable')}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onCloseAutoFocus={(event) => event.preventDefault()}>
          {current.variables.map((variable) => (
            <DropdownMenuItem
              key={variable.id}
              onSelect={() =>
                insertVariable(variable.id, variable.type === 'number' ? 'number' : null)
              }
            >
              {variable.name}
            </DropdownMenuItem>
          ))}
          {current.variables.length > 0 && <DropdownMenuSeparator />}
          {details.map((detail) => (
            <DropdownMenuItem key={detail.id} onSelect={() => insertVariable(detail.id, null)}>
              {detail.name}
            </DropdownMenuItem>
          ))}
          {details.length > 0 && <DropdownMenuSeparator />}
          {[BUILT_IN_VARIABLES.score, BUILT_IN_VARIABLES.progress].map((id) => (
            <DropdownMenuItem key={id} onSelect={() => insertVariable(id, 'percent')}>
              {variableLabel(current, id)}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => insertVariable(BUILT_IN_VARIABLES.language, null)}>
            {variableLabel(current, BUILT_IN_VARIABLES.language)}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <fieldset className="flex items-center gap-1">
        <legend className="sr-only">{t('text.paragraphDirection')}</legend>
        {(
          [
            [null, 'text.dirBox', 'text.dirBoxHint'],
            ['auto', 'text.dirAuto', 'text.dirAutoHint'],
            ['ltr', 'text.dirLtr', 'text.dirLtrHint'],
            ['rtl', 'text.dirRtl', 'text.dirRtlHint'],
          ] as const
        ).map(([dir, label, hint]) => (
          <button
            key={label}
            type="button"
            aria-pressed={state.dir === dir}
            title={t(hint)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => chain().setParagraphDirection(dir).run()}
            className={cn(
              'h-8 rounded-md px-2 text-xs outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
              state.dir === dir && 'bg-accent text-primary ring-1 ring-primary/40',
            )}
          >
            {t(label)}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

/**
 * A link on the selected words (Phase 5, ADR 0041): a web page, an email, or a company detail
 * such as `{PolicyURL}`, so each client's copy links to its own page. Ctrl+K in the text opens
 * it. In each language the text has its own links.
 */
function LinkMenu({
  editor,
  href,
  hasSelection,
}: {
  editor: Editor;
  href: string;
  hasSelection: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(href);
  const fieldId = useId();
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(EDIT_LINK_EVENT, show);
    return () => window.removeEventListener(EDIT_LINK_EVENT, show);
  }, []);
  useEffect(() => {
    if (open) setDraft(href);
  }, [open, href]);
  const placeholder = /\{[A-Za-z][A-Za-z0-9_]*\}/.test(draft);
  const problem = placeholder ? null : linkProblem(draft);
  const canLink = hasSelection || href !== '';
  const apply = () => {
    if (!canLink || (problem !== null && problem !== 'insecure')) return;
    editor.chain().focus().extendMarkRange('link').setLink({ href: draft.trim() }).run();
    setOpen(false);
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={t('text.link')}
          aria-pressed={href !== ''}
          title={t('text.linkHint')}
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            'inline-flex size-8 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4',
            href !== '' && 'bg-accent text-primary ring-1 ring-primary/40',
          )}
        >
          <LinkIcon aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          onOpenAutoFocus={skipTips}
          align="start"
          sideOffset={4}
          aria-label={t('text.link')}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
          className="z-50 grid w-80 gap-2 rounded-md border bg-popover p-3 text-popover-foreground shadow-md"
        >
          {!canLink ? (
            <p role="status" className="text-sm">
              {t('text.linkSelectFirst')}
            </p>
          ) : (
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                apply();
              }}
            >
              <WithTip about={t('text.linkAddress')} tip={t('text.linkHelp')}>
                <label htmlFor={fieldId} className="text-muted-foreground text-xs">
                  {t('text.linkAddress')}
                </label>
              </WithTip>
              <input
                id={fieldId}
                dir="ltr"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
              {draft.trim() !== '' && problem && (
                <p
                  role={problem === 'insecure' ? 'status' : 'alert'}
                  className={cn(
                    'text-xs',
                    problem === 'insecure' ? 'text-muted-foreground' : 'text-destructive',
                  )}
                >
                  <Message text={t(`text.linkProblem.${problem}`)} />
                </p>
              )}
              <div className="flex justify-end gap-2">
                {href !== '' && (
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().extendMarkRange('link').unsetLink().run();
                      setOpen(false);
                    }}
                    className="h-8 rounded-md px-3 text-sm hover:bg-accent"
                  >
                    {t('text.linkRemove')}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={problem !== null && problem !== 'insecure'}
                  className="h-8 rounded-md bg-primary px-3 text-primary-foreground text-sm disabled:opacity-50"
                >
                  {t('text.linkApply')}
                </button>
              </div>
            </form>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * The text colour (ADR 0015): the box's own colour, one of the course's colour roles, or any
 * fixed colour. Roles follow the course's colours when they change.
 */
function TextColourMenu({ value, onPick }: { value: string; onPick(colour: string | null): void }) {
  const { course } = useEditor();
  const palette = course.palette();
  const role = parseRole(value);
  const shown = value ? resolveColour(value, palette) : null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={t('text.color')}
          title={t('text.color')}
          className="flex h-8 w-9 items-center justify-center rounded-md border bg-background"
        >
          <span
            className="size-5 rounded-sm border"
            style={{ background: shown ?? 'transparent' }}
            aria-hidden="true"
          />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          aria-label={t('text.color')}
          className="z-50 grid w-60 gap-2 rounded-md border bg-popover p-3 text-popover-foreground shadow-md"
        >
          <Popover.Close asChild>
            <button
              type="button"
              aria-pressed={!value}
              onClick={() => onPick(null)}
              className="rounded-md px-2 py-1 text-start text-sm hover:bg-accent"
            >
              {t('text.colourOwn')}
            </button>
          </Popover.Close>
          <div className="flex flex-wrap gap-1.5">
            {COLOUR_ROLES.map((option) => (
              <Popover.Close asChild key={option}>
                <button
                  type="button"
                  aria-pressed={role?.role === option}
                  aria-label={t('colours.useRole', {
                    role: t(ROLE_NAMES[option]),
                    colour: palette[option],
                  })}
                  title={t('colours.useRole', {
                    role: t(ROLE_NAMES[option]),
                    colour: palette[option],
                  })}
                  onClick={() => onPick(roleColour(option))}
                  className={cn(
                    'size-7 rounded-full border',
                    role?.role === option && 'ring-2 ring-primary ring-offset-1',
                  )}
                  style={{ background: palette[option] }}
                />
              </Popover.Close>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="color"
              value={(shown && !role ? shown : '#1f2937').toLowerCase()}
              onChange={(event) => onPick(event.target.value.toUpperCase())}
              className="h-8 w-10 cursor-pointer rounded-md border bg-background p-0.5"
            />
            {t('text.colourOther')}
          </label>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The formatting the text painter carries (Phase 5): what the toolbar sets, links aside. */
interface PaintedMarks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string | null;
  fontSize: string | null;
  fontFamily: string | null;
}

/**
 * The format painter inside a text box (Phase 5, ADR 0041): picks up the formatting where the
 * caret or selection is, and gives it to the next words selected, by mouse or keyboard.
 */
function TextPainter({ editor }: { editor: Editor }) {
  const [held, setHeld] = useState<PaintedMarks | null>(null);
  const { notify } = useEditor();
  useEffect(() => {
    if (!held) return;
    const dom = editor.view.dom;
    const apply = () => {
      if (editor.state.selection.empty) return;
      let chain = editor.chain().focus();
      chain = held.bold ? chain.setBold() : chain.unsetBold();
      chain = held.italic ? chain.setItalic() : chain.unsetItalic();
      chain = held.underline ? chain.setUnderline() : chain.unsetUnderline();
      chain = held.color ? chain.setColor(held.color) : chain.unsetColor();
      chain = held.fontSize ? chain.setFontSize(held.fontSize) : chain.unsetFontSize();
      chain = held.fontFamily ? chain.setFontFamily(held.fontFamily) : chain.unsetFontFamily();
      chain.run();
      setHeld(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHeld(null);
      else if (event.shiftKey) apply();
    };
    dom.addEventListener('mouseup', apply);
    dom.addEventListener('keyup', onKey);
    return () => {
      dom.removeEventListener('mouseup', apply);
      dom.removeEventListener('keyup', onKey);
    };
  }, [editor, held]);
  const pickUp = () => {
    const style = editor.getAttributes('textStyle');
    setHeld({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      color: (style.color as string | undefined) || null,
      fontSize: (style.fontSize as string | undefined) || null,
      fontFamily: (style.fontFamily as string | undefined) || null,
    });
    notify(t('painter.textPicked'));
  };
  return (
    <Toggle
      label={t('painter.format')}
      hint={t('painter.text')}
      pressed={held !== null}
      onPress={() => (held ? setHeld(null) : pickUp())}
    >
      <PaintbrushIcon aria-hidden="true" />
    </Toggle>
  );
}
