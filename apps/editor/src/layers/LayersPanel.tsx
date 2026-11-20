import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { Layer } from '@haoua/course-format';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ClipboardPasteIcon,
  CopyIcon,
  PencilIcon,
  PlusIcon,
  ScissorsIcon,
  Trash2Icon,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '../components/ui/context-menu';
import { Input } from '../components/ui/input';
import { copyLayer, hasClip, paste } from '../editor/commands';
import { useEditor } from '../editor/editor-context';
import { commandFor, KEY_NAMES } from '../editor/shortcuts';
import { t } from '../i18n';
import { cn } from '../lib/utils';

/**
 * The slide's layers, top layer first, the base layer last, as Storyline lists them. The
 * picked layer is the one edited on the stage. Arrow keys pick, Alt+↑/↓ moves a layer up or
 * down, F2 renames, Delete removes; the mouse can drag layers.
 */
/** Renames the picked layer, as in Windows Explorer. */
const RENAME_KEY = 'F2';

export function LayersPanel() {
  const editor = useEditor();
  const { current, course, slideId, layerId, selectLayer, commit } = editor;
  const slide = current.slides.find((s) => s.id === slideId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const keepFocus = useRef(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // After a key press in the list, focus follows the picked layer, also after a delete.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the pick or list changes
  useEffect(() => {
    if (!keepFocus.current || renaming) return;
    keepFocus.current = false;
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }, [layerId, slide?.layers.length, renaming]);

  if (!slide) return null;
  // Top of the stack first.
  const named = [...slide.layers].reverse();
  const rows: Array<{ layer: Layer; base: boolean }> = [
    ...named.map((layer) => ({ layer, base: false })),
    { layer: slide.base, base: true },
  ];
  const picked = rows.find((row) => row.layer.id === layerId) ?? rows.at(-1);

  const add = () => {
    const name = t('layers.newName', { number: slide.layers.length + 1 });
    const id = commit(() => course.addLayer(slide.id, name));
    selectLayer(id);
    setRenaming(id);
  };

  const remove = (id: string) => {
    const index = rows.findIndex((row) => row.layer.id === id);
    commit(() => course.removeLayer(slide.id, id));
    const next = rows[index + 1] ?? rows[index - 1];
    selectLayer(next && next.layer.id !== id ? next.layer.id : null);
  };

  const cut = (id: string) => {
    if (copyLayer(editor, id)) remove(id);
  };

  /** Up the stack is later in the layer order. */
  const moveBy = (id: string, up: boolean) => {
    const order = slide.layers.map((layer) => layer.id);
    const index = order.indexOf(id);
    const target = index + (up ? 1 : -1);
    if (index === -1 || target < 0 || target >= order.length) return;
    commit(() => course.moveLayer(slide.id, id, target));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!picked || renaming) return;
    const index = rows.indexOf(picked);
    const id = picked.layer.id;
    const command = commandFor(event);
    let handled = true;
    if (event.key === 'F2' && !picked.base) setRenaming(id);
    else if (command === 'previousItem') selectLayer(rows[Math.max(0, index - 1)]?.layer.id ?? id);
    else if (command === 'nextItem')
      selectLayer(rows[Math.min(rows.length - 1, index + 1)]?.layer.id ?? id);
    else if (command === 'moveUp' && !picked.base) moveBy(id, true);
    else if (command === 'moveDown' && !picked.base) moveBy(id, false);
    else if (command === 'delete' && !picked.base) remove(id);
    // Stage W: layers copy and paste, also into another slide or project.
    else if (command === 'copy' && !picked.base) copyLayer(editor, id);
    else if (command === 'cut' && !picked.base) cut(id);
    else if (command === 'paste' && hasClip('layers')) void paste(editor);
    else handled = false;
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
      keepFocus.current = true;
    }
  };

  const onDragEnd = (event: DragEndEvent) => {
    const over = slide.layers.findIndex((layer) => layer.id === event.over?.id);
    if (over !== -1 && event.active.id !== event.over?.id) {
      commit(() => course.moveLayer(slide.id, String(event.active.id), over));
    }
  };

  return (
    <section
      aria-label={t('layers.region')}
      className="flex w-72 shrink-0 flex-col border-s bg-background"
    >
      <div className="flex items-center gap-1 border-b px-2 py-1">
        <h2 className="px-1 font-medium text-sm">{t('layers.title')}</h2>
        <Button size="sm" variant="ghost" onClick={add} title={t('layers.newHint')}>
          <PlusIcon aria-hidden="true" />
          {t('layers.new')}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!picked || picked.base}
          aria-label={t('layers.rename')}
          title={t('layers.renameHint')}
          onClick={() => picked && setRenaming(picked.layer.id)}
        >
          <PencilIcon aria-hidden="true" />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!picked || picked.base}
          aria-label={t('layers.delete')}
          title={t('layers.deleteHint')}
          onClick={() => picked && remove(picked.layer.id)}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      </div>
      {/* Under the header, where it has room (stage AC: beside the buttons it was squeezed). */}
      {slide.layers.length === 0 && (
        <p className="px-3 py-2 text-muted-foreground text-xs">{t('layers.empty')}</p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{
          announcements: {
            onDragStart: () => '',
            onDragOver: () => '',
            onDragEnd: () => t('layers.moved'),
            onDragCancel: () => '',
          },
          screenReaderInstructions: { draggable: t('layers.instructions') },
        }}
      >
        <SortableContext items={named.map((l) => l.id)} strategy={verticalListSortingStrategy}>
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <div
                ref={list}
                role="listbox"
                aria-label={t('layers.list')}
                tabIndex={-1}
                onKeyDown={onKeyDown}
                className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-1"
              >
                {rows.map(({ layer, base }) => (
                  <LayerRow
                    key={layer.id}
                    layer={layer}
                    base={base}
                    picked={layer.id === picked?.layer.id}
                    renaming={renaming === layer.id}
                    onPick={() => {
                      if (layer.id !== picked?.layer.id) selectLayer(base ? null : layer.id);
                    }}
                    onRename={(name) => {
                      if (name.trim() && name !== layer.name) {
                        commit(() => course.renameLayer(slide.id, layer.id, name.trim()));
                      }
                      setRenaming(null);
                      keepFocus.current = true;
                    }}
                  />
                ))}
              </div>
            </ContextMenuTrigger>
            {/* As the slide list's: what the buttons and keys do, on the layer right-clicked. */}
            <ContextMenuContent aria-label={t('menu.layers')}>
              <ContextMenuItem onSelect={add}>
                <PlusIcon aria-hidden="true" />
                {t('layers.new')}
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!picked || picked.base}
                onSelect={() => picked && setRenaming(picked.layer.id)}
              >
                <PencilIcon aria-hidden="true" />
                {t('layers.rename')}
                <ContextMenuShortcut>{RENAME_KEY}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                disabled={!picked || picked.base || named[0]?.id === picked.layer.id}
                onSelect={() => picked && moveBy(picked.layer.id, true)}
              >
                <ArrowUpIcon aria-hidden="true" />
                {t('menu.moveLayerUp')}
                <ContextMenuShortcut>{KEY_NAMES.moveUp}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!picked || picked.base || named.at(-1)?.id === picked.layer.id}
                onSelect={() => picked && moveBy(picked.layer.id, false)}
              >
                <ArrowDownIcon aria-hidden="true" />
                {t('menu.moveLayerDown')}
                <ContextMenuShortcut>{KEY_NAMES.moveDown}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                disabled={!picked || picked.base}
                onSelect={() => picked && cut(picked.layer.id)}
              >
                <ScissorsIcon aria-hidden="true" />
                {t('layers.cut')}
                <ContextMenuShortcut>{KEY_NAMES.cut}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!picked || picked.base}
                onSelect={() => picked && copyLayer(editor, picked.layer.id)}
              >
                <CopyIcon aria-hidden="true" />
                {t('layers.copy')}
                <ContextMenuShortcut>{KEY_NAMES.copy}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuItem disabled={!hasClip('layers')} onSelect={() => void paste(editor)}>
                <ClipboardPasteIcon aria-hidden="true" />
                {t('layers.paste')}
                <ContextMenuShortcut>{KEY_NAMES.paste}</ContextMenuShortcut>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                disabled={!picked || picked.base}
                onSelect={() => picked && remove(picked.layer.id)}
              >
                <Trash2Icon aria-hidden="true" />
                {t('layers.delete')}
                <ContextMenuShortcut>{KEY_NAMES.delete}</ContextMenuShortcut>
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>
        </SortableContext>
      </DndContext>
    </section>
  );
}

interface LayerRowProps {
  layer: Layer;
  base: boolean;
  picked: boolean;
  renaming: boolean;
  onPick(): void;
  onRename(name: string): void;
}

function LayerRow({ layer, base, picked, renaming, onPick, onRename }: LayerRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: layer.id,
    disabled: base || renaming,
  });
  const [draft, setDraft] = useState(layer.name);
  // dnd-kit marks a row it may not drag as disabled; the base layer can still be picked.
  const { 'aria-disabled': _notDisabled, ...rowAttributes } = attributes;
  useEffect(() => {
    if (renaming) setDraft(layer.name);
  }, [renaming, layer.name]);
  const name = base ? t('layers.base') : layer.name || t('layers.untitled');
  const count = t(layer.objects.length === 1 ? 'layers.oneObject' : 'layers.objects', {
    count: layer.objects.length,
  });

  if (renaming) {
    return (
      <div className="flex items-center gap-2 px-2 py-0.5">
        <Input
          autoFocus
          // Typing replaces the name (stage AC: a new layer's "Layer 1" stayed and the typed
          // name was added to it).
          onFocus={(event) => event.currentTarget.select()}
          aria-label={t('layers.renameField')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => onRename(draft)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onRename(draft);
            if (event.key === 'Escape') onRename(layer.name);
            event.stopPropagation();
          }}
          className="h-7"
        />
      </div>
    );
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the listbox handles the keys; focus picks
    <div
      ref={setNodeRef}
      {...rowAttributes}
      {...(base ? {} : listeners)}
      role="option"
      aria-selected={picked}
      aria-label={`${name}, ${count}`}
      tabIndex={picked ? 0 : -1}
      onClick={onPick}
      onFocus={onPick}
      onContextMenu={onPick}
      style={{
        transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined,
        transition,
      }}
      className={cn(
        'flex cursor-default select-none items-center justify-between gap-2 rounded-md px-2 py-1 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        picked ? 'bg-accent ring-1 ring-primary' : 'hover:bg-accent/60',
        base && 'text-muted-foreground',
        isDragging && 'z-10 opacity-80 shadow-md',
      )}
    >
      <span dir="auto" className="truncate">
        {name}
      </span>
      {/* The space keeps the count a word of its own, as the label has it (WCAG 2.5.3). */}
      <span className="shrink-0 text-muted-foreground text-xs tabular-nums">{` ${count}`}</span>
    </div>
  );
}
