interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  disabled?: boolean;
}

export function Pagination({ page, pageSize, total, onChange, disabled = false }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  return (
    <div className="pagination">
      <span className="pagination-info">
        共 {total} 条 · 第 {Math.min(page, totalPages)} / {totalPages} 页
      </span>
      <div className="pagination-actions">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onChange(page - 1)}
          disabled={disabled || page <= 1}
        >
          上一页
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onChange(page + 1)}
          disabled={disabled || page >= totalPages}
        >
          下一页
        </button>
      </div>
    </div>
  );
}
