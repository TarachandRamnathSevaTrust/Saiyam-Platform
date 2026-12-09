import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Building2, MapPin, ChevronDown, Check } from 'lucide-react';
import { School } from '@saiyam/shared';

interface ActiveSchoolBannerProps {
  title: string;
  activeSchool: School;
  availableSchools: School[];
  onSelectSchool: (school: School) => void;
  selectId: string;
  language: 'mr' | 'en';
  onBack?: () => void;
  actions?: React.ReactNode;
}

/**
 * High-visibility workbench header and active school switcher.
 * Ensures field trainers managing multiple schools always see clearly
 * which school is currently active before adding students, tests, or logs.
 */
export const ActiveSchoolBanner: React.FC<ActiveSchoolBannerProps> = ({
  title,
  activeSchool,
  availableSchools,
  onSelectSchool,
  selectId,
  language,
  onBack,
  actions,
}) => {
  const [isSchoolMenuOpen, setIsSchoolMenuOpen] = useState(false);
  const schoolMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isSchoolMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (schoolMenuRef.current && !schoolMenuRef.current.contains(e.target as Node)) {
        setIsSchoolMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isSchoolMenuOpen]);

  return (
    <div className="bg-white rounded-2xl border border-[#233d76]/15 shadow-2xs px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        {/* Left: Back + Title + Compact Active School Chip */}
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer shrink-0"
              title={language === 'mr' ? 'मागे जा' : 'Back'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight truncate">
              {title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-xs">
              <span className="inline-flex items-center space-x-1 font-bold text-[#233d76] min-w-0">
                <Building2 className="w-3.5 h-3.5 text-[#dfaf27] shrink-0" />
                <span className="truncate max-w-[190px] sm:max-w-[280px]">{activeSchool.name}</span>
              </span>
              <span className="inline-flex items-center space-x-0.5 text-[11px] text-slate-500 font-medium">
                <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                <span className="truncate max-w-[140px]">
                  {activeSchool.village}
                  {activeSchool.taluka ? `, ${activeSchool.taluka}` : ''}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Compact School Switcher + Action Pills */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {availableSchools.length > 1 && (
            <div ref={schoolMenuRef} className="relative flex-1 sm:flex-none max-w-full sm:max-w-[240px]">
              <button
                id={selectId}
                type="button"
                aria-label={language === 'mr' ? 'शाळा बदला' : 'Switch School'}
                aria-expanded={isSchoolMenuOpen}
                onClick={() => setIsSchoolMenuOpen((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-xs font-bold bg-slate-50 border border-[#233d76]/30 hover:border-[#233d76] rounded-xl px-2.5 py-1.5 text-[#233d76] focus:ring-2 focus:ring-[#233d76] focus:outline-hidden cursor-pointer"
              >
                <span className="truncate">
                  {activeSchool.name} ({activeSchool.village})
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    isSchoolMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isSchoolMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-64 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-40 py-1 max-h-60 overflow-y-auto">
                  {availableSchools.map((s) => {
                    const isSelected = s.id === activeSchool.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          onSelectSchool(s);
                          setIsSchoolMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#233d76]/10 text-[#233d76] font-extrabold'
                            : 'text-slate-700 hover:bg-slate-50 font-semibold'
                        }`}
                      >
                        <span className="truncate">
                          {s.name} ({s.village})
                        </span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#233d76] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {actions}
        </div>
      </div>
    </div>
  );
};
