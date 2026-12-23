// User Settings › Sheet Viewer › Move pieces to Learning (D of
// https://claude.ai/artifact/Tn6CBafXyNUELkKSoorCRE): how much practice
// moves a piece with no status, or Want to Learn, to Learning by itself, as
// named levels, each spelled out as the current rule. Shared with
// /mockup/user-settings. The rules themselves are the server's
// (internal/repo's learningPaceMet); keep the wording in step. Weeks are
// rolling, counted back from the day just practiced.

export const LEARNING_PACES = [
  { key: 'off', label: 'Off', rule: 'off. Pieces change status only when you set it.' },
  {
    key: 'quick',
    label: 'Quick',
    rule: 'practiced on 2 days within two weeks, not back to back.',
  },
  {
    key: 'steady',
    label: 'Steady',
    rule: 'practiced on 3 days within four weeks, not all in one week (default).',
  },
  {
    key: 'patient',
    label: 'Patient',
    rule: 'practiced on 6 days within four weeks, spread over at least 3 weeks.',
  },
] as const

export type LearningPace = (typeof LEARNING_PACES)[number]['key']
