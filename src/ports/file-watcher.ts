export interface FileWatcher {
  watch(noteId: string, onChange: () => void): Promise<() => void>;
}
