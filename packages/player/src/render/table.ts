import type { TableObject } from '@haoua/course-format';
import { renderRichText, type TextContext } from './rich-text';

/**
 * A table (Phase 5, ADR 0041) as a real HTML table, so screen readers read it as one: the
 * header row's cells are column headers and the header column's row headers. It takes the
 * language's direction, so in Arabic the first column is on the right. Columns get their
 * shares of the width; rows grow with their text.
 */
export function renderTable(
  object: TableObject,
  context: TextContext & { textDirection: 'ltr' | 'rtl'; font: string },
  setFont: (element: HTMLElement, font: string) => void,
): HTMLElement {
  const box = document.createElement('div');
  box.className = 'haoua-table-box';
  const table = document.createElement('table');
  table.className = 'haoua-table';
  table.dir = context.textDirection;
  table.lang = context.language;
  const { style } = object;
  setFont(table, context.font);
  table.style.fontSize = `${style.text.size}px`;
  table.style.color = style.text.color;
  table.style.opacity = String(style.opacity);
  const total = object.columns.reduce((sum, column) => sum + column.width, 0) || 1;
  const columns = document.createElement('colgroup');
  for (const column of object.columns) {
    const col = document.createElement('col');
    col.style.width = `${(column.width / total) * 100}%`;
    columns.append(col);
  }
  table.append(columns);
  const border =
    style.stroke && style.strokeWidth > 0 ? `${style.strokeWidth}px solid ${style.stroke}` : 'none';
  const body = document.createElement('tbody');
  object.rows.forEach((row, rowIndex) => {
    const tr = document.createElement('tr');
    row.cells.forEach((cell, columnIndex) => {
      const headerRow = object.header.row && rowIndex === 0;
      const headerColumn = object.header.column && columnIndex === 0;
      const element = document.createElement(headerRow || headerColumn ? 'th' : 'td');
      if (headerRow) element.setAttribute('scope', 'col');
      else if (headerColumn) element.setAttribute('scope', 'row');
      element.dataset.cellId = cell.id;
      element.style.border = border;
      element.style.padding = `${style.padding}px`;
      element.style.verticalAlign = style.verticalAlign;
      element.style.textAlign = 'start';
      const fill = headerRow || headerColumn ? (object.headerFill ?? style.fill) : style.fill;
      if (fill) element.style.background = fill;
      element.append(
        renderRichText(cell.content[context.language], {
          ...context,
          fallbackFonts: table.style.fontFamily,
        }),
      );
      tr.append(element);
    });
    body.append(tr);
  });
  table.append(body);
  box.append(table);
  return box;
}
