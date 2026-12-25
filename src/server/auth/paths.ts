// Where people are sent. In a module of its own, with no server-only code, so browser code can send someone to the
// login page too, for example when an action answers that the session has ended.
export const LOGIN_PATH = '/auth/login';
export const STUDY_PATH = '/study';
