import React, { useState } from 'react';
import CbtExamWizard from '../CbtExamWizard';
import JambPastQuestions from '../JambPastQuestions';
import InstitutionalAssessments from '../InstitutionalAssessments';

interface CbtTabViewProps {
  currentUser: any;
  onNavigateTab: (tab: string) => void;
}

type CbtSection = 'practice' | 'past_questions' | 'assessments';

export default function CbtTabView(_props: CbtTabViewProps) {
  const [activeSection, setActiveSection] = useState<CbtSection>('practice');

  const tabs: { id: CbtSection; label: string }[] = [
    { id: 'practice', label: 'Practice' },
    { id: 'past_questions', label: 'Past Questions' },
    { id: 'assessments', label: 'Assessments' },
  ];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-extrabold tracking-tight text-[#111A43]">CBT Practice</h1>
        <p className="mt-1 text-sm text-slate-500">Practise questions and prepare for your examinations.</p>
      </header>

      <nav aria-label="CBT sections" className="flex flex-wrap gap-2 border-b border-[#dce5f0] pb-3">
        {tabs.map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSection(tab.id)}
            aria-current={activeSection === tab.id ? 'page' : undefined}
            className={'rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ' + (
              activeSection === tab.id
                ? 'bg-[#111A43] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeSection === 'practice' && <CbtExamWizard />}
      {activeSection === 'past_questions' && <JambPastQuestions />}
      {activeSection === 'assessments' && <InstitutionalAssessments />}
    </div>
  );
}
