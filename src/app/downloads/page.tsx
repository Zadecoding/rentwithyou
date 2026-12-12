'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/context/AuthContext';
import Logo from '@/components/Logo';
import { formatRupeeLabel, parsePropertySpecs } from '@/lib/constants';
import {
  HelperProperty,
  buildInstagramCaption,
  buildPropertiesCsv,
  buildPropertyDetailsJson,
  buildPropertyDetailsText,
  createZipBlob,
  getPropertyFolderName,
  sanitizeFileName,
  triggerBlobDownload,
  ZipEntry,
} from '@/lib/downloadHelpers';
import {
  Download,
  Copy,
  Check,
  Search,
  FileSpreadsheet,
  FileJson,
  FolderArchive,
  Image as ImageIcon,
  MapPin,
  Lock,
  Mail,
  LogOut,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';

function extFromMime(mime: string | null): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('avif')) return 'avif';
  return 'jpg';
}

export default function DownloadsPage() {
  const { user, isLoading, isAdmin, isHelper, signInWithEmail, signOut } = useAuth();

  // Inline login state for direct visits to /downloads
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Properties state
  const [properties, setProperties] = useState<HelperProperty[]>([]);
  const [loadingProps, setLoadingProps] = useState(false);
  const [fetchError, setFetchError] = useState('');

  // Filters & Selection
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // UI feedback states
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [galleryProperty, setGalleryProperty] = useState<HelperProperty | null>(null);
  const [downloadingSingleId, setDownloadingSingleId] = useState<string | null>(null);

  // Bulk ZIP progress
  const [bulkProgress, setBulkProgress] = useState<{
    active: boolean;
    done: number;
    total: number;
    label: string;
  } | null>(null);
  const cancelBulkRef = useRef(false);

  const canAccess = isHelper || isAdmin;

  useEffect(() => {
    if (!canAccess) return;
    let active = true;

    async function loadHelperProperties() {
      setLoadingProps(true);
      setFetchError('');
      try {
        const res = await fetch('/api/helper/properties', { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok || !json.success) {
          if (active) setFetchError(json.error || 'Could not load properties.');
        } else if (active) {
          setProperties(Array.isArray(json.properties) ? json.properties : []);
        }
      } catch {
        if (active) setFetchError('Network error while loading properties.');
      } finally {
        if (active) setLoadingProps(false);
      }
    }

    void loadHelperProperties();
    return () => {
      active = false;
    };
  }, [canAccess]);

  const filteredProperties = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return properties.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      const specs = parsePropertySpecs(p);
      return (
        p.title.toLowerCase().includes(q) ||
        p.property_code.toLowerCase().includes(q) ||
        p.area.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.property_type.toLowerCase().includes(q) ||
        specs.cleanDescription.toLowerCase().includes(q)
      );
    });
  }, [properties, searchTerm, categoryFilter, statusFilter]);

  const totalPhotosCount = useMemo(
    () =>
      properties.reduce(
        (sum, p) => sum + (Array.isArray(p.images) ? p.images.filter(Boolean).length : 0),
        0
      ),
    [properties]
  );

  const targetProperties = useMemo(() => {
    if (selectedIds.size === 0) return filteredProperties;
    return filteredProperties.filter((p) => selectedIds.has(p.id));
  }, [filteredProperties, selectedIds]);

  const allFilteredSelected =
    filteredProperties.length > 0 && filteredProperties.every((p) => selectedIds.has(p.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredProperties.forEach((p) => next.delete(p.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filteredProperties.forEach((p) => next.add(p.id));
        return next;
      });
    }
  };

  const handleDirectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const { error } = await signInWithEmail(loginEmail.trim(), loginPassword);
      if (error) {
        setLoginError(error.message);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleCopyCaption = async (prop: HelperProperty) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const caption = buildInstagramCaption(prop, origin);
    await navigator.clipboard.writeText(caption);
    setCopiedId(prop.id);
    setTimeout(() => setCopiedId((curr) => (curr === prop.id ? null : curr)), 2000);
  };

  const fetchImageBytesForProperty = async (
    propertyId: string,
    index: number
  ): Promise<{ bytes: Uint8Array; ext: string } | null> => {
    try {
      const res = await fetch(
        `/api/helper/image?propertyId=${encodeURIComponent(propertyId)}&index=${index}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return null;
      const mime = res.headers.get('content-type');
      const buf = await res.arrayBuffer();
      return { bytes: new Uint8Array(buf), ext: extFromMime(mime) };
    } catch {
      return null;
    }
  };

  const handleDownloadSingleZip = async (prop: HelperProperty) => {
    setDownloadingSingleId(prop.id);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const encoder = new TextEncoder();
      const folder = getPropertyFolderName(prop);
      const images = Array.isArray(prop.images) ? prop.images.filter(Boolean) : [];

      const entries: ZipEntry[] = [
        {
          name: `${folder}/details.txt`,
          data: encoder.encode(buildPropertyDetailsText(prop, origin)),
        },
        {
          name: `${folder}/details.json`,
          data: encoder.encode(buildPropertyDetailsJson(prop, origin)),
        },
      ];

      const errors: string[] = [];
      const fetched = await Promise.all(
        images.map(async (url, idx) => {
          const result = await fetchImageBytesForProperty(prop.id, idx);
          return { idx, url, result };
        })
      );

      for (const item of fetched) {
        if (item.result) {
          entries.push({
            name: `${folder}/images/photo-${item.idx + 1}.${item.result.ext}`,
            data: item.result.bytes,
          });
        } else {
          errors.push(`Failed to download photo ${item.idx + 1}: ${item.url}`);
        }
      }

      if (errors.length > 0) {
        entries.push({
          name: `${folder}/download-notes.txt`,
          data: encoder.encode(errors.join('\n')),
        });
      }

      const zipBlob = createZipBlob(entries);
      triggerBlobDownload(zipBlob, `${folder}.zip`);
    } finally {
      setDownloadingSingleId(null);
    }
  };

  const handleDownloadBulkZip = async () => {
    if (targetProperties.length === 0) return;
    cancelBulkRef.current = false;

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const encoder = new TextEncoder();

    const imageTasks: Array<{ prop: HelperProperty; idx: number; url: string; folder: string }> = [];
    const entries: ZipEntry[] = [
      {
        name: 'all-properties.csv',
        data: encoder.encode(buildPropertiesCsv(targetProperties, origin)),
      },
      {
        name: 'all-properties.json',
        data: encoder.encode(
          JSON.stringify(
            targetProperties.map((p) => JSON.parse(buildPropertyDetailsJson(p, origin))),
            null,
            2
          )
        ),
      },
    ];

    for (const prop of targetProperties) {
      const folder = getPropertyFolderName(prop);
      entries.push({
        name: `${folder}/details.txt`,
        data: encoder.encode(buildPropertyDetailsText(prop, origin)),
      });
      entries.push({
        name: `${folder}/details.json`,
        data: encoder.encode(buildPropertyDetailsJson(prop, origin)),
      });
      const images = Array.isArray(prop.images) ? prop.images.filter(Boolean) : [];
      images.forEach((url, idx) => {
        imageTasks.push({ prop, idx, url, folder });
      });
    }

    const total = imageTasks.length;
    setBulkProgress({
      active: true,
      done: 0,
      total,
      label: `Preparing ${targetProperties.length} properties & ${total} photos...`,
    });

    const errors: string[] = [];
    let completed = 0;
    let cursor = 0;
    const concurrency = 4;

    const worker = async () => {
      while (cursor < imageTasks.length && !cancelBulkRef.current) {
        const currentIdx = cursor++;
        const task = imageTasks[currentIdx];
        const res = await fetchImageBytesForProperty(task.prop.id, task.idx);
        if (res) {
          entries.push({
            name: `${task.folder}/images/photo-${task.idx + 1}.${res.ext}`,
            data: res.bytes,
          });
        } else {
          errors.push(
            `[${task.prop.property_code}] Photo ${task.idx + 1} failed: ${task.url}`
          );
        }
        completed++;
        setBulkProgress({
          active: true,
          done: completed,
          total,
          label: `Downloading photos (${completed} / ${total})...`,
        });
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, total)) }, worker));

    if (cancelBulkRef.current) {
      setBulkProgress(null);
      return;
    }

    if (errors.length > 0) {
      entries.push({
        name: 'download-notes.txt',
        data: encoder.encode(errors.join('\n')),
      });
    }

    setBulkProgress({
      active: true,
      done: total,
      total,
      label: 'Creating ZIP archive...',
    });

    const dateStr = new Date().toISOString().slice(0, 10);
    const zipBlob = createZipBlob(entries);
    triggerBlobDownload(zipBlob, `rentwithyou-media-kit-${dateStr}.zip`);
    setBulkProgress(null);
  };

  const handleExportCsv = () => {
    if (targetProperties.length === 0) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const csv = buildPropertiesCsv(targetProperties, origin);
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `rentwithyou-properties-${dateStr}.csv`
    );
  };

  const handleExportJson = () => {
    if (targetProperties.length === 0) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const payload = targetProperties.map((p) => JSON.parse(buildPropertyDetailsJson(p, origin)));
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' }),
      `rentwithyou-properties-${dateStr}.json`
    );
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <div className="w-10 h-10 border-4 border-[#E59A38] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs text-gray-500">Verifying your session...</p>
      </div>
    );
  }

  // Not logged in -> Inline login screen
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white rounded-3xl p-8 border border-gray-200 shadow-lg">
          <div className="text-center mb-6">
            <div className="flex justify-center mb-4">
              <Logo variant="dark" height={48} />
            </div>
            <h1 className="text-2xl font-black text-[#1B2A4A]">Property Download Center</h1>
            <p className="text-xs text-gray-500 mt-1">
              Sign in with your authorized Rent With You team account to view and download
              property media kits for Instagram &amp; Facebook.
            </p>
          </div>

          {loginError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 text-red-700 text-xs border border-red-200">
              {loginError}
            </div>
          )}

          <form onSubmit={handleDirectLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Email Address</label>
              <div className="relative">
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Enter team email"
                  className="w-full text-xs font-medium pl-9 pr-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#E59A38]"
                />
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Password</label>
              <div className="relative">
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full text-xs font-medium pl-9 pr-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#E59A38]"
                />
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full py-3.5 rounded-xl bg-[#1B2A4A] hover:bg-[#142038] text-white font-extrabold text-sm transition shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {isLoggingIn ? 'Signing in...' : 'Sign In to Download Center'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Logged in, but neither Helper nor Admin
  if (!canAccess) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto mb-4">
          <Lock size={32} />
        </div>
        <h1 className="text-2xl font-black text-[#1B2A4A]">Download Center Restricted</h1>
        <p className="text-xs sm:text-sm text-gray-600 mt-2 leading-relaxed">
          Signed in as <span className="font-mono font-bold">{user.email}</span>. Bulk property
          media downloads are restricted to authorized Rent With You content accounts.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            href="/"
            className="px-5 py-2.5 rounded-xl bg-[#1B2A4A] text-white font-bold text-xs"
          >
            Back to Home
          </Link>
          <button
            onClick={signOut}
            className="px-5 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-bold text-xs hover:bg-gray-50 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1760px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 2xl:px-16 py-8 space-y-6">
      {/* Top Banner */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold uppercase tracking-wider">
              {isAdmin ? 'Admin Media Access' : 'Download-Only Helper Access'}
            </span>
            <span className="text-xs font-mono text-gray-500">{user.email}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#1B2A4A]">
            Property Media &amp; Download Center
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            Download property titles, full details, photos (ZIP), CSV sheets, and ready-made
            Instagram &amp; Facebook captions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={signOut}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-100 text-xs font-bold transition cursor-pointer"
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-[#FAF8F5] p-4 rounded-2xl border border-gray-200">
          <span className="text-[11px] font-bold text-gray-500 uppercase">Total Properties</span>
          <span className="text-2xl font-black text-[#1B2A4A] block mt-1">
            {properties.length}
          </span>
        </div>
        <div className="bg-[#FAF8F5] p-4 rounded-2xl border border-gray-200">
          <span className="text-[11px] font-bold text-gray-500 uppercase">Total Photos</span>
          <span className="text-2xl font-black text-[#1B2A4A] block mt-1">{totalPhotosCount}</span>
        </div>
        <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200">
          <span className="text-[11px] font-bold text-[#E59A38] uppercase">Showing Filtered</span>
          <span className="text-2xl font-black text-[#E59A38] block mt-1">
            {filteredProperties.length}
          </span>
        </div>
        <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-200">
          <span className="text-[11px] font-bold text-emerald-800 uppercase">Selected</span>
          <span className="text-2xl font-black text-emerald-700 block mt-1">
            {selectedIds.size > 0 ? selectedIds.size : 'All'}
          </span>
        </div>
      </div>

      {/* Filters & Bulk Export Toolbar */}
      <div className="bg-white rounded-3xl p-5 border border-gray-200 shadow-xs space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by title, code, sector/area, city..."
              className="w-full text-xs font-medium pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#E59A38]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full text-xs font-bold px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#E59A38]"
            >
              <option value="all">All Categories</option>
              <option value="rent">Rent</option>
              <option value="buy">Buy / Sale</option>
              <option value="commercial">Commercial</option>
              <option value="furniture">Furniture</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full text-xs font-bold px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#E59A38]"
            >
              <option value="all">All Statuses</option>
              <option value="approved">Approved Only</option>
              <option value="pending">Pending Only</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSelectAllFiltered}
              className="inline-flex items-center gap-2 text-xs font-bold text-[#1B2A4A] hover:text-[#E59A38] cursor-pointer"
            >
              {allFilteredSelected ? (
                <CheckSquare size={17} className="text-[#E59A38]" />
              ) : (
                <Square size={17} className="text-gray-400" />
              )}
              <span>
                {allFilteredSelected
                  ? 'Deselect All Filtered'
                  : `Select All Filtered (${filteredProperties.length})`}
              </span>
            </button>

            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs font-semibold text-gray-500 hover:text-gray-800 underline cursor-pointer"
              >
                Clear ({selectedIds.size})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={targetProperties.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 text-[#1B2A4A] font-bold text-xs transition disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet size={15} className="text-emerald-600" />
              <span>
                Export CSV ({targetProperties.length})
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              disabled={targetProperties.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 text-[#1B2A4A] font-bold text-xs transition disabled:opacity-40 cursor-pointer"
            >
              <FileJson size={15} className="text-blue-600" />
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadBulkZip}
              disabled={targetProperties.length === 0 || Boolean(bulkProgress?.active)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B2A4A] hover:bg-[#142038] text-white font-extrabold text-xs shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FolderArchive size={15} className="text-[#E59A38]" />
              <span>
                {selectedIds.size > 0
                  ? `Download Selected ZIP (${selectedIds.size})`
                  : `Download All ZIP (${filteredProperties.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* Bulk ZIP Progress Bar */}
        {bulkProgress?.active && (
          <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-amber-200 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[#1B2A4A]">
              <span className="flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-[#E59A38]" />
                {bulkProgress.label}
              </span>
              <button
                type="button"
                onClick={() => {
                  cancelBulkRef.current = true;
                }}
                className="text-rose-600 hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <div className="w-full h-2 rounded-full bg-gray-200 overflow-hidden">
              <div
                className="h-full bg-[#E59A38] transition-all duration-200"
                style={{
                  width: `${
                    bulkProgress.total > 0
                      ? Math.round((bulkProgress.done / bulkProgress.total) * 100)
                      : 100
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Error State */}
      {fetchError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Properties List */}
      {loadingProps ? (
        <div className="text-center py-16 bg-white rounded-3xl border border-gray-200">
          <div className="w-10 h-10 border-4 border-[#E59A38] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-gray-500">Loading all properties...</p>
        </div>
      ) : filteredProperties.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-3xl border border-gray-200">
          <p className="text-sm font-bold text-gray-700">No properties match your filters</p>
          <p className="text-xs text-gray-500 mt-1">Try clearing the search or category filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filteredProperties.map((prop) => {
            const specs = parsePropertySpecs(prop);
            const images = Array.isArray(prop.images) ? prop.images.filter(Boolean) : [];
            const coverImg =
              images[0] ||
              'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=600&auto=format&fit=crop&q=75';
            const isSelected = selectedIds.has(prop.id);
            const isExpanded = expandedId === prop.id;
            const isZippingThis = downloadingSingleId === prop.id;

            return (
              <div
                key={prop.id}
                className={`bg-white rounded-3xl border transition shadow-xs overflow-hidden flex flex-col justify-between ${
                  isSelected ? 'border-[#E59A38] ring-2 ring-[#E59A38]/20' : 'border-gray-200'
                }`}
              >
                <div className="p-5 sm:p-6 space-y-4">
                  {/* Top Row: Selection + Code + Badges */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleSelect(prop.id)}
                        className="mt-0.5 text-gray-500 hover:text-[#E59A38] cursor-pointer"
                        aria-label={`Select ${prop.title}`}
                      >
                        {isSelected ? (
                          <CheckSquare size={20} className="text-[#E59A38]" />
                        ) : (
                          <Square size={20} />
                        )}
                      </button>

                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 font-mono text-[10px] font-bold">
                            ID: {prop.property_code}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#1B2A4A]/10 text-[#1B2A4A] text-[10px] font-bold uppercase">
                            {prop.category}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              prop.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {prop.status}
                          </span>
                        </div>

                        <h2 className="text-base sm:text-lg font-extrabold text-[#1B2A4A] leading-snug">
                          {prop.title}
                        </h2>

                        <p className="flex items-center gap-1 text-xs text-gray-600 mt-1">
                          <MapPin size={13} className="text-[#E59A38] shrink-0" />
                          <span>
                            {prop.area}, {prop.city}
                            {prop.landmark ? ` • Near ${prop.landmark}` : ''}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-base sm:text-lg font-black text-[#1B2A4A]">
                        {formatRupeeLabel(prop.price_label)}
                      </span>
                    </div>
                  </div>

                  {/* Cover + Quick Specs */}
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div
                      onClick={() => setGalleryProperty(prop)}
                      className="relative w-full sm:w-44 h-36 rounded-2xl overflow-hidden bg-gray-100 shrink-0 cursor-pointer group"
                    >
                      <Image
                        src={coverImg}
                        alt={prop.title}
                        fill
                        unoptimized
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-bold flex items-center gap-1">
                        <ImageIcon size={11} />
                        {images.length} photos
                      </span>
                    </div>

                    <div className="flex-1 space-y-2.5">
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {prop.bedrooms && prop.bedrooms !== 'N/A' && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-gray-200 font-semibold text-gray-700">
                            {prop.bedrooms}
                          </span>
                        )}
                        <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-gray-200 font-semibold text-gray-700">
                          {prop.property_type}
                        </span>
                        {prop.furnishing && prop.furnishing !== 'N/A' && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-gray-200 font-semibold text-gray-700">
                            {prop.furnishing}
                          </span>
                        )}
                        {specs.area_sqft && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-gray-200 font-semibold text-gray-700">
                            {specs.area_sqft}
                          </span>
                        )}
                        {specs.floor && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-gray-200 font-semibold text-gray-700">
                            {specs.floor}
                          </span>
                        )}
                        {specs.deposit && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-gray-200 font-semibold text-gray-700">
                            Deposit: {specs.deposit}
                          </span>
                        )}
                        {(specs.no_brokerage || prop.listed_by_role === 'Owner') && (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-700">
                            No Brokerage
                          </span>
                        )}
                      </div>

                      <p
                        className={`text-xs text-gray-600 leading-relaxed ${
                          isExpanded ? '' : 'line-clamp-2'
                        }`}
                      >
                        {specs.cleanDescription || 'No description provided.'}
                      </p>

                      <div className="flex items-center gap-4 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : prop.id)}
                          className="inline-flex items-center gap-1 text-[#1B2A4A] hover:text-[#E59A38] cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          <span>{isExpanded ? 'Hide Details' : 'View Full Caption & Details'}</span>
                        </button>

                        <Link
                          href={`/property/${prop.property_code || prop.id}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 text-gray-500 hover:text-[#1B2A4A]"
                        >
                          <span>Public Page</span>
                          <ExternalLink size={12} />
                        </Link>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Ready-Made Social Caption */}
                  {isExpanded && (
                    <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-gray-200 space-y-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500 block">
                        Ready-to-Post Instagram / Facebook Caption
                      </span>
                      <pre className="text-xs text-gray-800 whitespace-pre-wrap font-sans leading-relaxed">
                        {buildInstagramCaption(
                          prop,
                          typeof window !== 'undefined' ? window.location.origin : ''
                        )}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Card Action Footer */}
                <div className="px-5 py-3.5 bg-[#FAF8F5] border-t border-gray-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyCaption(prop)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 text-[#1B2A4A] text-xs font-bold transition cursor-pointer"
                    >
                      {copiedId === prop.id ? (
                        <>
                          <Check size={14} className="text-emerald-600" />
                          <span className="text-emerald-700">Caption Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy size={14} />
                          <span>Copy Insta/FB Caption</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setGalleryProperty(prop)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 text-[#1B2A4A] text-xs font-bold transition cursor-pointer"
                    >
                      <ImageIcon size={14} />
                      <span>Photos ({images.length})</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownloadSingleZip(prop)}
                    disabled={isZippingThis}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E59A38] hover:bg-[#d68b2a] text-white text-xs font-extrabold shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    {isZippingThis ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Bundling ZIP...</span>
                      </>
                    ) : (
                      <>
                        <Download size={14} />
                        <span>Download All (ZIP)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Individual Photos & Details Modal */}
      {galleryProperty && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-mono font-bold text-gray-500">
                  ID: {galleryProperty.property_code}
                </span>
                <h3 className="text-lg font-black text-[#1B2A4A]">{galleryProperty.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setGalleryProperty(null)}
                className="p-2 rounded-xl hover:bg-gray-100 text-gray-600 cursor-pointer"
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Quick Actions inside Modal */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDownloadSingleZip(galleryProperty)}
                  disabled={downloadingSingleId === galleryProperty.id}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B2A4A] text-white text-xs font-extrabold cursor-pointer"
                >
                  <FolderArchive size={14} className="text-[#E59A38]" />
                  <span>Download Full ZIP (Photos + Details)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const origin = typeof window !== 'undefined' ? window.location.origin : '';
                    const txt = buildPropertyDetailsText(galleryProperty, origin);
                    const fileBase = sanitizeFileName(
                      `${galleryProperty.property_code}-${galleryProperty.title}`,
                      48
                    );
                    triggerBlobDownload(
                      new Blob([txt], { type: 'text/plain;charset=utf-8;' }),
                      `${fileBase}-details.txt`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 text-[#1B2A4A] text-xs font-bold hover:bg-gray-50 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Download Details (.txt)</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyCaption(galleryProperty)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 text-[#1B2A4A] text-xs font-bold hover:bg-gray-50 cursor-pointer"
                >
                  {copiedId === galleryProperty.id ? (
                    <>
                      <Check size={14} className="text-emerald-600" />
                      <span className="text-emerald-700">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} />
                      <span>Copy Insta/FB Caption</span>
                    </>
                  )}
                </button>
              </div>

              {/* Photos Grid */}
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-500 mb-3">
                  Property Images ({(galleryProperty.images || []).filter(Boolean).length})
                </h4>
                {(galleryProperty.images || []).filter(Boolean).length === 0 ? (
                  <p className="text-xs text-gray-500">No images uploaded for this property.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    {(galleryProperty.images || []).filter(Boolean).map((imgUrl, idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl border border-gray-200 overflow-hidden bg-gray-50 flex flex-col"
                      >
                        <div className="relative h-40 w-full bg-gray-100">
                          <Image
                            src={imgUrl}
                            alt={`${galleryProperty.title} photo ${idx + 1}`}
                            fill
                            unoptimized
                            className="object-cover"
                          />
                        </div>
                        <div className="p-2.5 flex items-center justify-between bg-white border-t border-gray-100">
                          <span className="text-[11px] font-bold text-gray-600">
                            Photo {idx + 1}
                          </span>
                          <a
                            href={`/api/helper/image?propertyId=${encodeURIComponent(
                              galleryProperty.id
                            )}&index=${idx}&download=1`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E59A38] hover:bg-[#d68b2a] text-white text-[11px] font-bold transition"
                          >
                            <Download size={12} />
                            <span>Save</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
