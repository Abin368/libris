import { BookPageLoader } from '@/components/book-page-loader';

export default function BooksLoading() {
  return (
    <main className="page-shell-wide">
      <BookPageLoader
        message="Turning to your next chapter..."
        size="full"
      />
    </main>
  );
}
