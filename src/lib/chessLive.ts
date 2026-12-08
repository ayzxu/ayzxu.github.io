/* chessLive — the position on Andy Chess's board, for anything else that
   shows it: the stone chess table on the campus mirrors the game you're
   playing. A plain module store (one page, one game). */

export const START_POSITION = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const chessLive = {
  /** the position, as FEN */
  fen: START_POSITION,
  /** bumped whenever it changes */
  version: 0,
};

export function publishChess(fen: string) {
  if (fen === chessLive.fen) return;
  chessLive.fen = fen;
  chessLive.version++;
}
