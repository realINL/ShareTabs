const STATUS_LABELS = {
  seen: 'Просмотрено',
  interesting: 'Интересно',
  contacted: 'Написали',
  rejected: 'Отказ',
  bought: 'Куплено',
};

const COLUMNS = [
  'site',
  'external_id',
  'url',
  'title',
  'status',
  'status_label',
  'comment',
  'author',
  'created_at',
  'updated_at',
];

function csvValue(value) {
  if (value === null || value === undefined) return '""';
  const text = value instanceof Date ? value.toISOString() : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

export function listingsToCsv(rows) {
  const lines = [COLUMNS.map(csvValue).join(',')];

  for (const row of rows) {
    const values = COLUMNS.map((column) => {
      if (column === 'status_label') {
        return STATUS_LABELS[row.status] || row.status;
      }
      return row[column];
    });
    lines.push(values.map(csvValue).join(','));
  }

  return lines.join('\r\n');
}

export { STATUS_LABELS };
