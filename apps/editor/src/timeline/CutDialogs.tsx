import { useState } from 'react';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { CheckboxField } from '../components/ui/fields';
import { Message } from '../components/ui/info-tip';
import { NativeSelect } from '../components/ui/native-select';
import { t } from '../i18n';

/** A cut point Split at pauses offers: where, and the words that start there, if any. */
export interface OfferedCut {
  atMs: number;
  words: string;
}

/**
 * Split at pauses… (Session 3 on 0.8.6, ADR 0052): the cut points Haoua found, each ticked, for
 * the author to confirm before anything is cut.
 */
export function SplitDialog({
  name,
  cuts,
  onSplit,
  onClose,
}: {
  name: string;
  cuts: readonly OfferedCut[];
  onSplit(cuts: number[]): void;
  onClose(): void;
}) {
  const [chosen, setChosen] = useState(() => new Set(cuts.map((cut) => cut.atMs)));
  const seconds = (ms: number) => (ms / 1000).toFixed(1);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle tip={cuts.length ? t('cut.help') : undefined}>
            {t('cut.title', { name })}
          </DialogTitle>
          {cuts.length === 0 && (
            <DialogDescription>
              <Message text={t('cut.noPauses')} />
            </DialogDescription>
          )}
        </DialogHeader>
        {cuts.length > 0 && (
          <div className="grid max-h-72 gap-2 overflow-y-auto" data-cut-points>
            {cuts.map((cut) => (
              <CheckboxField
                key={cut.atMs}
                label={
                  cut.words
                    ? t('cut.pointBefore', { at: seconds(cut.atMs), words: cut.words })
                    : t('cut.point', { at: seconds(cut.atMs) })
                }
                checked={chosen.has(cut.atMs)}
                onChange={(checked) =>
                  setChosen((now) => {
                    const next = new Set(now);
                    if (checked) next.add(cut.atMs);
                    else next.delete(cut.atMs);
                    return next;
                  })
                }
              />
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t(cuts.length ? 'common.cancel' : 'common.close')}
          </Button>
          {cuts.length > 0 && (
            <Button
              disabled={chosen.size === 0}
              onClick={() => {
                onSplit([...chosen].sort((a, b) => a - b));
                onClose();
              }}
            >
              {t('cut.split', { count: chosen.size + 1 })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Move to layer… (Session 3 on 0.8.6): a part onto another of its slide's layers. */
export function MoveToLayerDialog({
  name,
  layers,
  onMove,
  onClose,
}: {
  name: string;
  /** The slide's other layers: the slide itself, or a reveal. */
  layers: ReadonlyArray<{ id: string; name: string }>;
  onMove(layerId: string): void;
  onClose(): void;
}) {
  const [layerId, setLayerId] = useState(layers[0]?.id ?? '');
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle tip={t('cut.moveHelp')}>{t('cut.moveTitle', { name })}</DialogTitle>
        </DialogHeader>
        <NativeSelect
          aria-label={t('cut.layer')}
          value={layerId}
          onChange={(event) => setLayerId(event.target.value)}
        >
          {layers.map((layer) => (
            <option key={layer.id} value={layer.id}>
              {layer.name}
            </option>
          ))}
        </NativeSelect>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!layerId}
            onClick={() => {
              onMove(layerId);
              onClose();
            }}
          >
            {t('cut.move')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
