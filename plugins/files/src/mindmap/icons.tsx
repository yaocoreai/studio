const paths = {
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  document: 'M5 3h10l4 4v14H5zM9 11h6M9 15h6',
  map: 'M2 9h6v6H2zM16 3h6v6h-6zM16 15h6v6h-6zM8 12h4M16 6h-4v12h4',
  style:
    'M3 6h12m4 0h2M3 12h2m4 0h12M3 18h9m4 0h5M15 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  preview: 'M2 12Q12 -4 22 12Q12 28 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  edit: 'M4 16L16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  center: 'M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  refresh: 'M20 10a8 8 0 1 0-.8 6M20 4v6h-6',
  expand: 'M9 6l6 6-6 6',
  collapse: 'M15 6l-6 6 6 6',
}
export function Glyph({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
