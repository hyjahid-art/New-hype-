import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe2, Plus, Search, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

interface BaseCountrySelectorProps {
  placeholder?: string;
  allowAdd?: boolean;
  disabled?: boolean;
  className?: string;
}

interface SingleCountrySelectorProps extends BaseCountrySelectorProps {
  mode: 'single';
  value: string;
  onChange: (country: string) => void;
  includeAllOption?: boolean;
  allOptionLabel?: string;
}

interface MultiCountrySelectorProps extends BaseCountrySelectorProps {
  mode: 'multi';
  values: string[];
  onChange: (countries: string[]) => void;
}

export type CountrySelectorProps = SingleCountrySelectorProps | MultiCountrySelectorProps;

export function CountrySelector(props: CountrySelectorProps) {
  const {
    placeholder = 'Select destination country...',
    allowAdd = true,
    disabled = false,
    className = '',
  } = props;

  const { countries, addCountry, permissions } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [addingMode, setAddingMode] = useState(false);
  const [newCountryName, setNewCountryName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const canAdd =
    allowAdd &&
    (permissions.canManageSettings ||
      permissions.canManageTemplates ||
      permissions.canManageStudents);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeCountries = useMemo(
    () => countries.filter((c) => c.active),
    [countries]
  );

  // Include selected legacy/inactive countries safely so historical selections never break
  const displayOptions = useMemo(() => {
    const selectedSet = new Set<string>(
      props.mode === 'single'
        ? props.value && props.value !== 'all'
          ? [props.value]
          : []
        : props.values
    );

    const activeNames = new Set(activeCountries.map((c) => c.name.toLowerCase()));
    const merged: { name: string; active: boolean }[] = activeCountries.map((c) => ({
      name: c.name,
      active: true,
    }));

    for (const sel of selectedSet) {
      if (sel && !activeNames.has(sel.toLowerCase())) {
        merged.push({ name: sel, active: false });
      }
    }

    const q = search.trim().toLowerCase();
    if (!q) return merged;
    return merged.filter((opt) => opt.name.toLowerCase().includes(q));
  }, [activeCountries, props, search]);

  const handleCreateCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = newCountryName.trim().replace(/\s+/g, ' ');
    if (trimmed.length < 2) {
      setAddError('Enter a valid country name (at least 2 characters).');
      return;
    }

    const existingMatch = countries.find(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existingMatch) {
      setAddError(`"${existingMatch.name}" already exists in the country list.`);
      return;
    }

    setSubmitting(true);
    setAddError(null);
    try {
      const created = await addCountry(trimmed);
      if (props.mode === 'single') {
        props.onChange(created.name);
        setOpen(false);
      } else {
        if (!props.values.includes(created.name)) {
          props.onChange([...props.values, created.name]);
        }
      }
      setNewCountryName('');
      setAddingMode(false);
      setSearch('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to add country.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleMultiCountry = (name: string) => {
    if (props.mode !== 'multi') return;
    const exists = props.values.includes(name);
    if (exists) {
      props.onChange(props.values.filter((v) => v !== name));
    } else {
      props.onChange([...props.values, name]);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {props.mode === 'multi' ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {activeCountries.map((c) => {
              const selected = props.values.includes(c.name);
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleMultiCountry(c.name)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    selected
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setOpen((prev) => !prev);
                setAddingMode(true);
                setAddError(null);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span>{canAdd ? 'Search / Add Country' : 'Search Countries'}</span>
            </button>
          </div>

          {props.values.some(
            (v) => !activeCountries.some((c) => c.name.toLowerCase() === v.toLowerCase())
          ) && (
            <div className="flex flex-wrap gap-1.5">
              {props.values
                .filter(
                  (v) => !activeCountries.some((c) => c.name.toLowerCase() === v.toLowerCase())
                )
                .map((legacy) => (
                  <span
                    key={legacy}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-slate-100 text-slate-700 border border-slate-200 rounded-md"
                  >
                    {legacy} (Inactive)
                    <button
                      type="button"
                      onClick={() => toggleMultiCountry(legacy)}
                      className="text-slate-400 hover:text-red-700"
                      aria-label={`Remove ${legacy}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen((prev) => !prev);
            setAddError(null);
          }}
          className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md flex items-center justify-between gap-2 text-left hover:border-slate-300 disabled:bg-slate-50"
        >
          <span className="truncate text-slate-900">
            {props.includeAllOption && props.value === 'all'
              ? props.allOptionLabel || 'All Countries'
              : props.value || placeholder}
          </span>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      )}

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-40 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden min-w-[260px]">
          <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search country..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-slate-50 text-xs">
            {props.mode === 'single' && props.includeAllOption && (
              <button
                type="button"
                onClick={() => {
                  props.onChange('all');
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-50 ${
                  props.value === 'all' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700'
                }`}
              >
                <span>{props.allOptionLabel || 'All Countries'}</span>
                {props.value === 'all' && <Check className="w-3.5 h-3.5 text-blue-700" />}
              </button>
            )}

            {displayOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-slate-400">
                No matching countries found.
              </div>
            ) : (
              displayOptions.map((opt) => {
                const isSelected =
                  props.mode === 'single'
                    ? props.value.toLowerCase() === opt.name.toLowerCase()
                    : props.values.some((v) => v.toLowerCase() === opt.name.toLowerCase());
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => {
                      if (props.mode === 'single') {
                        props.onChange(opt.name);
                        setOpen(false);
                      } else {
                        toggleMultiCountry(opt.name);
                      }
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-50 ${
                      isSelected ? 'bg-blue-50/70 text-blue-700 font-semibold' : 'text-slate-700'
                    }`}
                  >
                    <span>
                      {opt.name}
                      {!opt.active && (
                        <span className="ml-1.5 text-[11px] text-slate-400">(Inactive)</span>
                      )}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {canAdd && (
            <div className="p-2.5 border-t border-slate-200 bg-slate-50">
              {!addingMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setAddingMode(true);
                    setAddError(null);
                    if (search.trim()) setNewCountryName(search.trim());
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add New Country</span>
                </button>
              ) : (
                <form onSubmit={handleCreateCountry} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Add New Destination Country
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingMode(false);
                        setAddError(null);
                      }}
                      className="text-[11px] text-slate-500 hover:text-slate-800"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCountryName}
                      onChange={(e) => {
                        setNewCountryName(e.target.value);
                        setAddError(null);
                      }}
                      placeholder="e.g. Netherlands, New Zealand"
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                    >
                      {submitting ? 'Adding...' : 'Add'}
                    </button>
                  </div>
                  {addError && <p className="text-[11px] text-red-700">{addError}</p>}
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
