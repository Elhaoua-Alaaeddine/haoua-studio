import {
  ArrowDownIcon,
  ArrowDownToLineIcon,
  ArrowUpIcon,
  ArrowUpToLineIcon,
  ClipboardPasteIcon,
  CopyIcon,
  CopyPlusIcon,
  GroupIcon,
  PencilIcon,
  ScissorsIcon,
  SquareDashedMousePointerIcon,
  Trash2Icon,
  UngroupIcon,
} from 'lucide-react';
import { useRef } from 'react';
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from '../components/ui/context-menu';
import {
  arrange,
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  groupSelection,
  hasClip,
  paste,
  ungroupSelection,
} from '../editor/commands';
import { useEditor } from '../editor/editor-context';
import { KEY_NAMES } from '../editor/shortcuts';
import { t } from '../i18n';

interface StageMenuProps {
  /** Opens the text of the one selected box for editing, when it has text. */
  onEditText: (() => void) | null;
  onSelectAll(): void;
}

/** The stage's right-click menu: what the keys do, for whatever is selected. */
export function StageMenu({ onEditText, onSelectAll }: StageMenuProps) {
  const editor = useEditor();
  const selected = editor.selection.length > 0;
  const slide = editor.current.slides.find((s) => s.id === editor.slideId);
  const layer = slide
    ? [slide.base, ...slide.layers].find((l) => l.id === editor.layerId)
    : undefined;
  const groupSelected = editor.selection.some(
    (id) => layer?.objects.find((o) => o.id === id)?.type === 'group',
  );
  // Focus goes back to the stage when the menu closes, unless a text box was opened.
  const toText = useRef(false);
  return (
    <ContextMenuContent
      aria-label={t('menu.stage')}
      onCloseAutoFocus={(event) => {
        if (!toText.current) return;
        toText.current = false;
        event.preventDefault();
      }}
    >
      {onEditText && (
        <>
          <ContextMenuItem
            onSelect={() => {
              toText.current = true;
              onEditText();
            }}
          >
            <PencilIcon aria-hidden="true" />
            {t('menu.editText')}
            <ContextMenuShortcut>{'F2'}</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}
      <ContextMenuItem disabled={!selected} onSelect={() => cutSelection(editor)}>
        <ScissorsIcon aria-hidden="true" />
        {t('menu.cut')}
        <ContextMenuShortcut>{KEY_NAMES.cut}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!selected} onSelect={() => copySelection(editor)}>
        <CopyIcon aria-hidden="true" />
        {t('menu.copy')}
        <ContextMenuShortcut>{KEY_NAMES.copy}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!hasClip()} onSelect={() => paste(editor)}>
        <ClipboardPasteIcon aria-hidden="true" />
        {hasClip('slides') ? t('menu.pasteSlides') : t('menu.paste')}
        <ContextMenuShortcut>{KEY_NAMES.paste}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!selected} onSelect={() => duplicateSelection(editor)}>
        <CopyPlusIcon aria-hidden="true" />
        {t('menu.duplicate')}
        <ContextMenuShortcut>{KEY_NAMES.duplicate}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!selected} onSelect={() => deleteSelection(editor)}>
        <Trash2Icon aria-hidden="true" />
        {t('menu.delete')}
        <ContextMenuShortcut>{KEY_NAMES.delete}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem
        disabled={editor.selection.length < 2}
        onSelect={() => groupSelection(editor)}
      >
        <GroupIcon aria-hidden="true" />
        {t('menu.group')}
        <ContextMenuShortcut>{KEY_NAMES.group}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!groupSelected} onSelect={() => ungroupSelection(editor)}>
        <UngroupIcon aria-hidden="true" />
        {t('menu.ungroup')}
        <ContextMenuShortcut>{KEY_NAMES.ungroup}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={!selected} onSelect={() => arrange(editor, 'front')}>
        <ArrowUpToLineIcon aria-hidden="true" />
        {t('menu.bringToFront')}
        <ContextMenuShortcut>{KEY_NAMES.bringToFront}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!selected} onSelect={() => arrange(editor, 'forward')}>
        <ArrowUpIcon aria-hidden="true" />
        {t('menu.bringForward')}
        <ContextMenuShortcut>{KEY_NAMES.bringForward}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!selected} onSelect={() => arrange(editor, 'backward')}>
        <ArrowDownIcon aria-hidden="true" />
        {t('menu.sendBackward')}
        <ContextMenuShortcut>{KEY_NAMES.sendBackward}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuItem disabled={!selected} onSelect={() => arrange(editor, 'back')}>
        <ArrowDownToLineIcon aria-hidden="true" />
        {t('menu.sendToBack')}
        <ContextMenuShortcut>{KEY_NAMES.sendToBack}</ContextMenuShortcut>
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={onSelectAll}>
        <SquareDashedMousePointerIcon aria-hidden="true" />
        {t('menu.selectAll')}
        <ContextMenuShortcut>{KEY_NAMES.selectAll}</ContextMenuShortcut>
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
