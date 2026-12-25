import { useCallback, useState, type ReactNode } from "react";
import {
  ErrorCode,
  useDropzone,
  type Accept,
  type AcceptGroup,
  type FileError,
  type FileRejection,
} from "react-dropzone";
import {
  AlertCircle,
  File as FileIcon,
  FolderOpen,
  Trash2,
  Upload,
} from "lucide-react";
import { cn } from "../utils/cn";

export interface FileDropzoneProps {
  /** 允许的文件类型映射（react-dropzone Accept 格式） */
  accept?: Accept | AcceptGroup[];
  /** 最大单文件字节数 */
  maxSize?: number;
  /** 最小单文件字节数 */
  minSize?: number;
  /** 最大文件数量 */
  maxFiles?: number;
  /** 是否允许多选，默认 true */
  multiple?: boolean;
  /** 是否禁用 */
  disabled?: boolean;
  /** 受控已选浏览器 File 列表 */
  files?: File[];
  /** 已选 File 列表变更回调 */
  onFilesChange?: (files: File[]) => void;
  /** 拒绝回调 */
  onRejections?: (rejections: FileRejection[]) => void;
  /**
   * 桌面桥接增强（Tauri / pywebview）：调用原生系统文件选择器获取真实磁盘路径。
   * 返回 null 或空数组表示用户取消。
   */
  onNativePick?: () => Promise<string[] | null>;
  /** 受控已选本地磁盘路径列表 */
  nativePaths?: string[];
  /** 本地磁盘路径列表变更回调 */
  onNativePathsChange?: (paths: string[]) => void;
  /** 主标题文案 */
  label?: ReactNode;
  /** 辅助说明文案 */
  description?: ReactNode;
  /** 原生选择按钮文案，默认“系统选择文件” */
  nativePickLabel?: string;
  /** 外层容器样式 */
  className?: string;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function translateFileError(
  error: FileError,
  options: { maxSize?: number; minSize?: number; maxFiles?: number },
): string {
  switch (error.code) {
    case ErrorCode.FileInvalidType:
      return "文件类型不支持";
    case ErrorCode.FileTooLarge:
      return options.maxSize
        ? `文件超过大小上限（最大 ${formatFileSize(options.maxSize)}）`
        : "文件大小超出限制";
    case ErrorCode.FileTooSmall:
      return options.minSize
        ? `文件小于最小要求（最小 ${formatFileSize(options.minSize)}）`
        : "文件体积过小";
    case ErrorCode.TooManyFiles:
      return options.maxFiles
        ? `一次最多选择 ${options.maxFiles} 个文件`
        : "文件数量超出限制";
    default:
      return error.message || "文件不符合上传要求";
  }
}

interface RejectionItem {
  fileName: string;
  messages: string[];
}

/**
 * 文件拖拽上传与桌面原生路径选择组件（基于 react-dropzone v20）。
 */
export function FileDropzone({
  accept,
  maxSize,
  minSize,
  maxFiles,
  multiple = true,
  disabled = false,
  files: controlledFiles,
  onFilesChange,
  onRejections,
  onNativePick,
  nativePaths: controlledNativePaths,
  onNativePathsChange,
  label = "拖拽文件到此处，或点击选择文件",
  description,
  nativePickLabel = "系统选择文件",
  className,
}: FileDropzoneProps) {
  const [uncontrolledFiles, setUncontrolledFiles] = useState<File[]>([]);
  const [uncontrolledNativePaths, setUncontrolledNativePaths] = useState<string[]>([]);
  const [rejections, setRejections] = useState<RejectionItem[]>([]);
  const [pickingNative, setPickingNative] = useState(false);

  const isFilesControlled = controlledFiles !== undefined;
  const currentFiles = isFilesControlled ? controlledFiles : uncontrolledFiles;

  const isNativeControlled = controlledNativePaths !== undefined;
  const currentNativePaths = isNativeControlled
    ? controlledNativePaths
    : uncontrolledNativePaths;

  const updateFiles = useCallback(
    (next: File[]) => {
      if (!isFilesControlled) {
        setUncontrolledFiles(next);
      }
      onFilesChange?.(next);
    },
    [isFilesControlled, onFilesChange],
  );

  const updateNativePaths = useCallback(
    (next: string[]) => {
      if (!isNativeControlled) {
        setUncontrolledNativePaths(next);
      }
      onNativePathsChange?.(next);
    },
    [isNativeControlled, onNativePathsChange],
  );

  const handleDrop = useCallback(
    (acceptedFiles: File[], fileRejections: FileRejection[]) => {
      if (acceptedFiles.length > 0) {
        const nextFiles = multiple
          ? [...currentFiles, ...acceptedFiles]
          : acceptedFiles.slice(0, 1);
        updateFiles(nextFiles);
      }

      if (fileRejections.length > 0) {
        setRejections(
          fileRejections.map((rej) => ({
            fileName: rej.file.name,
            messages: rej.errors.map((err) =>
              translateFileError(err, { maxSize, minSize, maxFiles }),
            ),
          })),
        );
        onRejections?.(fileRejections);
      } else {
        setRejections([]);
      }
    },
    [currentFiles, maxFiles, maxSize, minSize, multiple, onRejections, updateFiles],
  );

  const {
    getRootProps,
    getInputProps,
    isDragActive,
    isDragReject,
  } = useDropzone({
    accept,
    maxSize,
    minSize,
    maxFiles,
    multiple,
    disabled,
    onDrop: handleDrop,
  });

  const handleRemoveFile = useCallback(
    (index: number) => {
      updateFiles(currentFiles.filter((_, i) => i !== index));
    },
    [currentFiles, updateFiles],
  );

  const handleRemoveNativePath = useCallback(
    (index: number) => {
      updateNativePaths(currentNativePaths.filter((_, i) => i !== index));
    },
    [currentNativePaths, updateNativePaths],
  );

  const handleNativePickClick = useCallback(async () => {
    if (!onNativePick || disabled || pickingNative) return;
    setPickingNative(true);
    try {
      const picked = await onNativePick();
      if (picked && picked.length > 0) {
        setRejections([]);
        const merged = multiple
          ? Array.from(new Set([...currentNativePaths, ...picked]))
          : picked.slice(0, 1);
        updateNativePaths(merged);
      }
    } finally {
      setPickingNative(false);
    }
  }, [
    currentNativePaths,
    disabled,
    multiple,
    onNativePick,
    pickingNative,
    updateNativePaths,
  ]);

  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      <div
        {...getRootProps({
          className: cn(
            "relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors outline-none",
            "focus-visible:border-focus-ring",
            disabled && "pointer-events-none opacity-50",
            isDragReject
              ? "border-error bg-error-bg text-error"
              : isDragActive
                ? "border-brand bg-brand-tint-weak text-text"
                : "border-border bg-side text-text hover:border-border-hover hover:bg-card-hover",
          ),
        })}
      >
        <input {...getInputProps()} />
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-card",
            isDragReject
              ? "text-error"
              : isDragActive
                ? "border-brand-tint-border text-brand"
                : "text-text-dim",
          )}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-text">
            {isDragReject
              ? "存在不支持的文件类型或数量超限"
              : isDragActive
                ? "松开鼠标以添加文件"
                : label}
          </p>
          {description ? (
            <p className="text-xs text-muted">{description}</p>
          ) : null}
        </div>

        {onNativePick ? (
          <div className="pt-1">
            <button
              type="button"
              disabled={disabled || pickingNative}
              onClick={(event) => {
                event.stopPropagation();
                void handleNativePickClick();
              }}
              className="msui-surface-btn inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-text"
            >
              <FolderOpen className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              {pickingNative ? "正在打开系统对话框…" : nativePickLabel}
            </button>
          </div>
        ) : null}
      </div>

      {rejections.length > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-lg border border-error-strip-border bg-error-bg px-3 py-2 text-xs text-error"
        >
          {rejections.map((item, idx) => (
            <div key={`${item.fileName}-${idx}`} className="flex items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>{item.fileName}</strong>：{item.messages.join("；")}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {currentFiles.length > 0 ? (
        <ul className="flex flex-col gap-1.5" aria-label="已选文件列表">
          {currentFiles.map((file, idx) => (
            <li
              key={`${file.name}-${file.size}-${idx}`}
              className="flex items-center gap-2.5 rounded-md border border-border-subtle bg-card px-3 py-2 text-xs text-text"
            >
              <FileIcon className="h-3.5 w-3.5 shrink-0 text-text-dim" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
              <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">
                {formatFileSize(file.size)}
              </span>
              <button
                type="button"
                aria-label={`移除文件 ${file.name}`}
                onClick={() => handleRemoveFile(idx)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted transition-colors hover:bg-error-bg hover:text-error"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {currentNativePaths.length > 0 ? (
        <ul className="flex flex-col gap-1.5" aria-label="已选本地路径列表">
          {currentNativePaths.map((filePath, idx) => (
            <li
              key={`${filePath}-${idx}`}
              className="flex items-center gap-2.5 rounded-md border border-border-subtle bg-card px-3 py-2 text-xs text-text"
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                {filePath}
              </span>
              <button
                type="button"
                aria-label={`移除路径 ${filePath}`}
                onClick={() => handleRemoveNativePath(idx)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted transition-colors hover:bg-error-bg hover:text-error"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
