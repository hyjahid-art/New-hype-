import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { DocumentRequiredStatus, StudentDocument } from '../types/crm';
import { formatShortDate } from '../utils/crmRules';
import { getDocumentStatusTone, StatusText } from './StatusText';

interface UploadDocumentModalProps {
  studentId: string;
  existingDoc?: StudentDocument;
  prefill?: {
    documentType: string;
    category: string;
    requiredStatus: DocumentRequiredStatus;
  };
  onClose: () => void;
}

export function UploadDocumentModal({
  studentId,
  existingDoc,
  prefill,
  onClose,
}: UploadDocumentModalProps) {
  const { state, addOrUploadDocument } = useWorkspace();
  const [documentType, setDocumentType] = useState(
    existingDoc?.documentType || prefill?.documentType || ''
  );
  const [category, setCategory] = useState(
    existingDoc?.category ||
      prefill?.category ||
      state.organization.documentCategories[0] ||
      'Academic'
  );
  const [requiredStatus, setRequiredStatus] = useState<DocumentRequiredStatus>(
    existingDoc?.requiredStatus || prefill?.requiredStatus || 'Required'
  );
  const [expiryDate, setExpiryDate] = useState(existingDoc?.expiryDate || '');
  const [remarks, setRemarks] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    size: string;
    type: string;
    dataUrl?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('File exceeds 5 MB prototype limit.');
      return;
    }
    setError(null);
    const sizeStr =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    if (file.size <= 350 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        setSelectedFile({
          name: file.name,
          size: sizeStr,
          type: file.type || 'application/octet-stream',
          dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
        });
      };
      reader.readAsDataURL(file);
    } else {
      setSelectedFile({
        name: file.name,
        size: sizeStr,
        type: file.type || 'application/octet-stream',
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentType.trim()) {
      setError('Document type name is required.');
      return;
    }
    if (existingDoc && !selectedFile) {
      setError('Select a file to upload a new version.');
      return;
    }

    addOrUploadDocument({
      studentId,
      existingDocId: existingDoc?.id,
      documentType: documentType.trim(),
      category,
      requiredStatus,
      fileName: selectedFile?.name,
      fileSize: selectedFile?.size,
      fileType: selectedFile?.type,
      fileDataUrl: selectedFile?.dataUrl,
      expiryDate: expiryDate || undefined,
      remarks: remarks.trim() || undefined,
      isConfidentialFinancial: category === 'Financial',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {existingDoc ? `Upload File: ${existingDoc.documentType}` : 'Request / Upload Student Document'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Document Type <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={documentType}
              disabled={Boolean(existingDoc)}
              onChange={(e) => setDocumentType(e.target.value)}
              placeholder="e.g. Valid Passport Bio Page, Consolidated Transcripts"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md disabled:bg-slate-50"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                {state.organization.documentCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Requirement Status
              </label>
              <select
                value={requiredStatus}
                onChange={(e) => setRequiredStatus(e.target.value as DocumentRequiredStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="Required">Required</option>
                <option value="Optional">Optional</option>
                <option value="Not Applicable">Not Applicable</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              File Upload {existingDoc ? '(Required for new version)' : '(Leave empty to request as Missing)'}
            </label>
            <label className="flex items-center justify-center gap-2 px-4 py-4 border border-dashed border-slate-300 rounded-md bg-slate-50/60 hover:bg-slate-50 cursor-pointer text-xs text-slate-600">
              <Upload className="w-4 h-4 text-slate-400" />
              <span>
                {selectedFile
                  ? `${selectedFile.name} (${selectedFile.size})`
                  : 'Choose PDF, JPG, PNG, or DOCX file (max 5 MB)'}
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Remarks (Optional)
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Notes for reviewer..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              {selectedFile ? 'Store File (Set Received)' : 'Save Document Slot'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ReviewDocumentModalProps {
  doc: StudentDocument;
  onClose: () => void;
}

export function ReviewDocumentModal({ doc, onClose }: ReviewDocumentModalProps) {
  const { reviewDocument, permissions } = useWorkspace();
  const [decision, setDecision] = useState<'Approved' | 'Rejected'>('Approved');
  const [rejectionReason, setRejectionReason] = useState(doc.rejectionReason || '');
  const [remarks, setRemarks] = useState(doc.remarks || '');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (decision === 'Rejected' && !rejectionReason.trim()) {
      setError('A rejection reason is mandatory when rejecting a document.');
      return;
    }
    reviewDocument({
      documentId: doc.id,
      decision,
      rejectionReason: decision === 'Rejected' ? rejectionReason.trim() : undefined,
      remarks: remarks.trim() || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg shadow-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Document Verification & History
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{doc.documentType}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Current File Preview / Metadata */}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">
                {doc.fileName || 'No file uploaded yet'}
              </span>
              <StatusText label={doc.status} tone={getDocumentStatusTone(doc.status)} />
            </div>
            <div className="text-slate-500">
              Category: {doc.category} · Uploaded: {formatShortDate(doc.uploadDate)}
              {doc.expiryDate ? ` · Expires: ${formatShortDate(doc.expiryDate)}` : ''}
            </div>
            {doc.fileDataUrl && doc.fileType?.startsWith('image/') && (
              <div className="mt-2 border border-slate-200 rounded overflow-hidden bg-white">
                <img
                  src={doc.fileDataUrl}
                  alt={doc.fileName || doc.documentType}
                  className="max-h-48 mx-auto object-contain"
                />
              </div>
            )}
          </div>

          {/* Version History */}
          <div>
            <h4 className="text-xs font-semibold text-slate-700 mb-2">
              Version History ({doc.versionHistory.length})
            </h4>
            {doc.versionHistory.length === 0 ? (
              <p className="text-xs text-slate-500">No file versions uploaded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md text-xs">
                {[...doc.versionHistory].reverse().map((v) => (
                  <li key={v.version} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-700">v{v.version}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="text-slate-900 truncate">{v.fileName}</span>
                      {v.remarks && (
                        <div className="text-slate-500 mt-0.5">{v.remarks}</div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <StatusText label={v.status} tone={getDocumentStatusTone(v.status)} />
                      <div className="text-[11px] text-slate-400 font-mono">
                        {formatShortDate(v.uploadDate)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Review Decision Form */}
          {permissions.canReviewDocuments && doc.fileName && (
            <form onSubmit={handleSubmit} className="pt-3 border-t border-slate-200 space-y-4">
              {error && (
                <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
                  {error}
                </div>
              )}

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Review Decision
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDecision('Approved')}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-md border ${
                      decision === 'Approved'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Approve Document
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecision('Rejected')}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-md border ${
                      decision === 'Rejected'
                        ? 'bg-red-700 text-white border-red-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Reject & Request Re-upload
                  </button>
                </div>
              </div>

              {decision === 'Rejected' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rejection Reason <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    rows={2}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Explain clearly why the document was rejected (e.g. blurry scan, expired date)..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reviewer Remarks (Optional)
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  Save Decision
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
