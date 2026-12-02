import React from 'react';
import { ArrowLeft, Building2, MapPin } from 'lucide-react';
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
  return (
    <div className="bg-white rounded-2xl border-2 border-[#233d76]/15 shadow-xs overflow-hidden">
      {/* Row 1: Page Title & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
        <div className="flex items-center space-x-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer shrink-0"
              title={language === 'mr' ? 'मागे जा' : 'Back'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-tight">
            {title}
          </h2>
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>

      {/* Row 2: Highlighted Active School Bar & Large Switcher */}
      <div className="bg-[#f0da9a]/25 border-t border-[#dfaf27]/40 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center space-x-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#233d76] text-[#dfaf27] flex items-center justify-center shrink-0 shadow-2xs">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider bg-[#233d76] text-[#dfaf27] px-2 py-0.5 rounded">
                {language === 'mr' ? 'सक्रिय शाळा' : 'Active School'}
              </span>
              {availableSchools.length > 1 && (
                <span className="text-[11px] font-bold text-[#233d76]/80">
                  {language === 'mr'
                    ? `(एकूण ${availableSchools.length} शाळांपैकी)`
                    : `(${availableSchools.length} schools available)`}
                </span>
              )}
            </div>
            <div className="text-base sm:text-xl font-black text-[#233d76] leading-snug mt-0.5 break-words">
              {activeSchool.name}
            </div>
            <div className="text-xs sm:text-sm text-slate-600 font-semibold flex items-center space-x-1">
              <MapPin className="w-3.5 h-3.5 text-[#233d76]/70 shrink-0" />
              <span>
                {activeSchool.village}
                {activeSchool.taluka ? `, ${activeSchool.taluka}` : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 shrink-0 w-full md:w-auto">
          <label
            htmlFor={selectId}
            className="text-xs font-extrabold text-[#233d76] shrink-0"
          >
            {language === 'mr' ? 'शाळा बदला:' : 'Switch School:'}
          </label>
          <select
            id={selectId}
            name="schoolId"
            value={activeSchool.id}
            onChange={(e) => {
              const found = availableSchools.find((s) => s.id === e.target.value);
              if (found) onSelectSchool(found);
            }}
            className="w-full md:w-auto md:min-w-[260px] lg:min-w-[300px] text-sm font-bold bg-white border-2 border-[#233d76]/35 hover:border-[#233d76] rounded-xl px-3.5 py-2.5 text-[#233d76] focus:ring-2 focus:ring-[#233d76] focus:outline-hidden cursor-pointer shadow-2xs"
          >
            {availableSchools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.village})
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
