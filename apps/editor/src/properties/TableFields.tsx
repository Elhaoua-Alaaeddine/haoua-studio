import type { TableObject } from '@haoua/course-format';
import type { ObjectAddress } from '@haoua/schema';
import { ColourRoleField } from '../components/ColourRoleField';
import { FieldGroup, NumberField } from '../components/ui/fields';
import { useEditor } from '../editor/editor-context';
import { t } from '../i18n';

/**
 * A table's rows and columns (Phase 5, ADR 0041): how many, whether the first row and column
 * are headers, the headers' fill, and each column's share of the width, in per cent. The same
 * in both languages; only the cells' text is per language.
 */
export function TableFields({ object, address }: { object: TableObject; address: ObjectAddress }) {
  const { course, commit } = useEditor();
  const palette = course.palette();
  const total = object.columns.reduce((sum, column) => sum + column.width, 0) || 1;
  return (
    <FieldGroup title={t('table.title')}>
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label={t('table.rows')}
          min={1}
          max={20}
          value={object.rows.length}
          onCommit={(rows) =>
            commit(() => course.resizeTable(address, rows ?? 1, object.columns.length))
          }
        />
        <NumberField
          label={t('table.columns')}
          min={1}
          max={8}
          value={object.columns.length}
          onCommit={(columns) =>
            commit(() => course.resizeTable(address, object.rows.length, columns ?? 1))
          }
        />
      </div>
      {(
        [
          ['row', 'table.headerRow'],
          ['column', 'table.headerColumn'],
        ] as const
      ).map(([which, label]) => (
        <label key={which} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={object.header[which]}
            onChange={(event) =>
              commit(() => course.setTableHeader(address, { [which]: event.target.checked }))
            }
          />
          {t(label)}
        </label>
      ))}
      <ColourRoleField
        label={t('table.headerFill')}
        value={course.objectAt(address).get('headerFill') as string | null}
        palette={palette}
        noneLabel={t('props.none')}
        onCommit={(fill) => commit(() => course.setTableHeader(address, {}, fill))}
      />
      <div className="grid grid-cols-2 gap-2">
        {object.columns.map((column, index) => (
          <NumberField
            key={column.id}
            label={t('table.width', { n: index + 1 })}
            unit="%"
            min={5}
            max={95}
            value={Math.round((column.width / total) * 100)}
            onCommit={(percent) =>
              commit(() =>
                course.setColumnWidth(address, column.id, ((percent ?? 10) / 100) * total),
              )
            }
          />
        ))}
      </div>
      <p className="text-muted-foreground text-xs">{t('table.help')}</p>
    </FieldGroup>
  );
}
