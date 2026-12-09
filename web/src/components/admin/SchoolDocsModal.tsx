import React from 'react';
import { School, SchoolDocument } from '@saiyam/shared';
import { isSafeMediaUrl } from '../../lib/security';
import { X, FileText, Download, CheckCircle2, Clock, ExternalLink } from 'lucide-react';

interface Props {
  school: School;
  documents: SchoolDocument[];
  language: 'mr' | 'en';
  onClose: () => void;
}

const DOC_SLOTS: {
  type: SchoolDocument['documentType'];
  titleEn: string;
  titleMr: string;
  subtitleEn: string;
  subtitleMr: string;
}[] = [
  {
    type: 'REQUEST_LETTER',
    titleEn: 'HM Permission Letter',
    titleMr: 'मुख्याध्यापक परवानगी पत्र',
    subtitleEn: 'Signed approval letter from school Principal / Headmaster',
    subtitleMr: 'शाळेचे मुख्याध्यापक / प्राचार्य यांचे स्वाक्षरीसह संमती पत्र',
  },
  {
    type: 'STAMPED_COMPLETION_SHEET',
    titleEn: 'Stamped Logbook / Official Seal',
    titleMr: 'शाळेचा शिक्का असलेले लॉगबुक',
    subtitleEn: 'School-stamped completion & attendance verification sheet',
    subtitleMr: 'शाळेच्या अधिकृत शिक्क्यासह सत्र पूर्णता व उपस्थिती पत्रक',
  },
];

export const SchoolDocsModal: React.FC<Props> = ({
  school,
  documents,
  language,
  onClose,
}) => {
  const safeDocs = documents.filter((d) => isSafeMediaUrl(d.fileUrl));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#233d76] px-5 py-4 text-white flex items-start justify-between gap-3 shrink-0">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f0da9a] block">
              {language === 'mr' ? 'शाळा कागदपत्रे व अधिकृत शिक्का' : 'School Documents & Official Seal'}
            </span>
            <h3 className="text-base sm:text-lg font-bold trust-heading mt-0.5">{school.name}</h3>
            <p className="text-xs text-slate-200 mt-0.5">
              {school.village}
              {school.taluka ? `, ${school.taluka}` : ''}
              {school.district ? `, ${school.district}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={language === 'mr' ? 'बंद करा' : 'Close'}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {DOC_SLOTS.map((slot) => {
              const doc = safeDocs.find((d) => d.documentType === slot.type);
              const isPdf = Boolean(
                doc &&
                  (doc.fileUrl.toLowerCase().startsWith('data:application/pdf') ||
                    doc.fileUrl.toLowerCase().includes('.pdf') ||
                    (doc.title || '').toLowerCase().endsWith('.pdf'))
              );

              return (
                <div
                  key={slot.type}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                    doc ? 'bg-white border-emerald-200 shadow-2xs' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-[#233d76]">
                          {language === 'mr' ? slot.titleMr : slot.titleEn}
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          {language === 'mr' ? slot.subtitleMr : slot.subtitleEn}
                        </p>
                      </div>
                      {doc ? (
                        <span className="inline-flex items-center space-x-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{language === 'mr' ? 'अपलोड झाले' : 'Uploaded'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full shrink-0">
                          <Clock className="w-3 h-3" />
                          <span>{language === 'mr' ? 'प्रलंबित' : 'Pending'}</span>
                        </span>
                      )}
                    </div>

                    {doc ? (
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                        {isPdf ? (
                          <iframe
                            src={doc.fileUrl}
                            title={doc.title || slot.titleEn}
                            className="w-full h-56 bg-white"
                          />
                        ) : (
                          <img
                            src={doc.fileUrl}
                            alt={doc.title || slot.titleEn}
                            referrerPolicy="no-referrer"
                            className="w-full h-56 object-contain bg-slate-100"
                          />
                        )}
                      </div>
                    ) : (
                      <div className="h-44 rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-center p-4 text-slate-400">
                        <FileText className="w-7 h-7 mb-1.5 text-slate-300" />
                        <p className="text-xs font-semibold">
                          {language === 'mr'
                            ? 'प्रशिक्षकाने अद्याप हे कागदपत्र अपलोड केलेले नाही.'
                            : 'Not uploaded yet by Field Trainer.'}
                        </p>
                      </div>
                    )}
                  </div>

                  {doc && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-700 truncate">{doc.title || 'Document'}</p>
                        {doc.uploadedAt && (
                          <p className="text-slate-400">
                            {new Date(doc.uploadedAt).toLocaleDateString('en-IN')}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={doc.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          referrerPolicy="no-referrer"
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{language === 'mr' ? 'उघडा' : 'Open'}</span>
                        </a>
                        <a
                          href={doc.fileUrl}
                          download={doc.title || `${slot.type.toLowerCase()}.jpg`}
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-[#233d76] hover:bg-[#1a2d57] text-white font-bold transition-colors"
                        >
                          <Download className="w-3 h-3" />
                          <span>{language === 'mr' ? 'डाऊनलोड' : 'Download'}</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
