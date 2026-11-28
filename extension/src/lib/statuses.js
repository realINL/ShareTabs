(function (global) {
  'use strict';

  const STATUSES = [
    { value: 'seen', label: 'Просмотрено', color: '#6b7280' },
    { value: 'interesting', label: 'Интересно', color: '#2563eb' },
    { value: 'contacted', label: 'Написали', color: '#f59e0b' },
    { value: 'rejected', label: 'Отказ', color: '#dc2626' },
    { value: 'bought', label: 'Куплено', color: '#7c3aed' },
  ];

  const NEW = { value: 'new', label: 'Новое', color: '#16a34a' };

  const byValue = Object.fromEntries(STATUSES.map((status) => [status.value, status]));

  function getStatus(value) {
    if (value === 'new') return NEW;
    return byValue[value] || null;
  }

  const api = {
    NEW,
    STATUSES,
    ALL: [NEW, ...STATUSES],
    getStatus,
    isValidStoredStatus(value) {
      return Object.prototype.hasOwnProperty.call(byValue, value);
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.STStatuses = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
