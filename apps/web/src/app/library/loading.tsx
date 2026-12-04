import { BookPageLoader } from '@/components/book-page-loader';

export default function LibraryLoading() {
  return (
    <main className="page-shell-wide">
      <BookPageLoader message="Opening your bookshelf..." size="full" />
    </main>
  );
}
