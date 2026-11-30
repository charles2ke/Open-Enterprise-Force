import type { Translation } from '../../index.ts';

export default {
  title: 'ファイル',
  upload: 'アップロード',
  uploadFiles: 'ファイルをアップロード',
  empty: 'ファイルはまだありません。',
  emptyEditable: 'ファイルはまだありません。ここにドロップするか、アップロードしてください。',
  fromActivity: '{activity} に添付',
  delete: '{name} を削除',
  deleteTitle: 'ファイルを削除しますか？',
  deleteMessage: '「{name}」は完全に削除されます。',
  deleted: '「{name}」を削除しました',
  uploaded: '「{name}」をアップロードしました',
  uploadedCount: { other: '{count} 件のファイルをアップロードしました' },
  maxSize: '1 ファイルあたり最大 {size} です。',
  tooLarge: '「{name}」は上限の {limit} を超えています',
} satisfies Translation['recordFiles'];
