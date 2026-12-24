'use client';

import React, { useState } from 'react';

interface SubjectListInputProps {
  subjects: {
    subject: string;
    importance: number;
    difficulty: 'Dễ' | 'Trung bình' | 'Khó'; 
  }[];
  onSubjectChange: (subjects: any[]) => void;
}

export default function SubjectListInput({ subjects, onSubjectChange }: SubjectListInputProps) {

  const handleChange = (index: number, field: keyof typeof subjects[0], value: string) => {
    const newSubjects = [...subjects];
    newSubjects[index] = { ...newSubjects[index], [field]: value }; 
    onSubjectChange(newSubjects); 
  };

  const handleAdd = () => {
    onSubjectChange([
      ...subjects,
      { subject: '', importance: 3, difficulty: 'Trung bình' }, 
    ]);
  };

  const handleRemove = (index: number) => {
    const newSubjects = subjects.filter((_, i) => i !== index);
    onSubjectChange(newSubjects); 
  };

  return (
    <div className="space-y-3">
      {subjects.map((subject, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            type="text"
            value={subject.subject}
            onChange={(e) => handleChange(index, 'subject', e.target.value)} 
            className="flex-1 border border-border-strong rounded-sm px-3 py-2"
            placeholder="Tên môn học..."
          />
          <button
            type="button"
            onClick={() => handleRemove(index)}
            className="text-destructive hover:text-destructive-text"
            disabled={subjects.length === 1}
          >
            ✕
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={handleAdd}
        className="text-link hover:underline text-sm"
      >
        + Thêm môn học
      </button>
    </div>
  );
}
