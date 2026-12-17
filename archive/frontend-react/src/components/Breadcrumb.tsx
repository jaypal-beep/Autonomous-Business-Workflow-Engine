// UX4G Breadcrumb contract: nav › ol.list › li.item › a.link, current page as text with aria-current.
export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="ux4g-breadcrumb ux4g-breadcrumb-divider">
      <ol className="ux4g-breadcrumb-list ux4g-d-flex ux4g-ai-center ux4g-flex-wrap">
        {items.map((it, i) => (
          <li key={i} className="ux4g-breadcrumb-item ux4g-d-flex ux4g-ai-center">
            {it.href ? (
              <a className="ux4g-breadcrumb-link ux4g-d-flex ux4g-ai-center ux4g-gap-x-xs" href={it.href}>
                {i === 0 && <span className="ux4g-icon-outlined" aria-hidden="true">home</span>}
                {it.label}
              </a>
            ) : (
              <span aria-current="page">{it.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
