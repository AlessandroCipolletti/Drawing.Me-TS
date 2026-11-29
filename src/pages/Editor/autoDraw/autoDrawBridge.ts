let stopForHistory: (commit: boolean) => Promise<void> = () => Promise.resolve()

export const setAutoDrawHistoryStop = (stop: (commit: boolean) => Promise<void>) => {
  stopForHistory = stop
}

export const stopAutoDrawForHistory = (commit: boolean) => stopForHistory(commit)
