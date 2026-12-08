export type TurnFileEntry = {
  file_id: string;
  path: string;
  change_type: string;
  before_hash: string | null;
  after_hash: string | null;
  call_ids: string[];
  diff_state: string;
  added: number | null;
  removed: number | null;
  reason_codes: string[];
};
export type TurnFileChanges = {
  schema_version: number;
  conversation_id: string;
  turn_id: string;
  revision: number;
  phase: string;
  collection_scope: string;
  completeness: string;
  reason_codes: string[];
  files: TurnFileEntry[];
  added: number;
  removed: number;
};
export type TurnFileDiff = {
  conversation_id: string;
  turn_id: string;
  file_id: string;
  diff_state: string;
  patch: string | null;
  reason_codes: string[];
};
export type TurnFileChangesList = { turns: TurnFileChanges[]; uncollected_turn_ids: string[] };
