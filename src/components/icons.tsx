import type { ReactNode } from 'react'

function icon(paths: ReactNode) {
  return function Icon({ size = 18 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {paths}
      </svg>
    )
  }
}

export const PlusIcon = icon(<path d="M10 4v12M4 10h12" />)
export const LibraryIcon = icon(<path d="M4 4v12M8 4v12M12 4.6l4 11.2" />)
export const DatasetIcon = icon(<path d="M3.5 5h13v4h-13zM3.5 11.5h13M3.5 15h8" />)
export const SettingsIcon = icon(<path d="M3 6h7M14 6h3M3 14h3M10 14h7M12 4v4M8 12v4" />)
export const SearchIcon = icon(<path d="M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM13 13l3.5 3.5" />)
export const CloseIcon = icon(<path d="M5 5l10 10M15 5L5 15" />)
export const CheckIcon = icon(<path d="M4 10.5l4 4 8-9" />)
export const EditIcon = icon(<path d="M4 16l.8-3.4L13 4.4l2.6 2.6-8.2 8.2zM11.4 6l2.6 2.6" />)
export const TrashIcon = icon(<path d="M4 6h12M8 6V4h4v2M5.5 6l.7 10h7.6l.7-10" />)
export const DownloadIcon = icon(<path d="M10 3.5v9M6 9l4 4 4-4M4 16.5h12" />)
export const FileIcon = icon(<path d="M5 3h6.5L15 6.5V17H5zM11.5 3v3.5H15" />)
export const FolderIcon = icon(<path d="M3 5.5h5l1.6 2H17v8H3z" />)
export const LinkIcon = icon(<path d="M8.5 11.5l3-3M9 6.5l1.4-1.4a3 3 0 0 1 4.3 4.3L13.3 11M11 13.5l-1.4 1.4a3 3 0 0 1-4.3-4.3L6.7 9" />)
export const WarningIcon = icon(<path d="M10 3.5l7 12.5H3zM10 8.5v3.2M10 13.9v.1" />)
export const BackIcon = icon(<path d="M12 4.5L6.5 10l5.5 5.5" />)
export const MergeIcon = icon(<path d="M4 4.5c0 4 6 3 6 7v4M16 4.5c0 4-6 3-6 7M7.5 13l2.5 2.5 2.5-2.5" />)
