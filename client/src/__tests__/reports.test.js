import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { SuggestionBox, DuplicateNotice, PersonalDataNotice, ReportActions, mergeReports } from '../components/ReportHelp';

const report = { _id: 'r1', category: 'theft', description: 'Phone snatched', upvotes: 2, isMine: false, hasUpvoted: false, hasFlagged: false };

test('the AI suggestion is labelled and only a click changes the category', () => {
  const onUse = jest.fn();
  const onDismiss = jest.fn();
  const { rerender } = render(
    <SuggestionBox suggestion={{ category: 'theft', confidence: 'high' }} currentCategory="harassment" onUse={onUse} onDismiss={onDismiss} />
  );
  const box = screen.getByRole('status', { name: 'AI suggestion' });
  expect(box).toHaveTextContent('AI suggestion (check before you use it)');
  expect(box).toHaveTextContent('Category: theft (high confidence)');
  expect(onUse).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Use this category' }));
  expect(onUse).toHaveBeenCalledTimes(1);
  // once chosen, the button goes away; dismiss still works
  rerender(<SuggestionBox suggestion={{ category: 'theft' }} currentCategory="theft" onUse={onUse} onDismiss={onDismiss} />);
  expect(screen.queryByRole('button', { name: 'Use this category' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

test('a duplicate shows the existing report and offers to agree with it', () => {
  const onAgree = jest.fn();
  render(<DuplicateNotice existing={report} onAgree={onAgree} onCancel={jest.fn()} />);
  expect(screen.getByRole('alert')).toHaveTextContent('A similar report already exists here');
  expect(screen.getByRole('alert')).toHaveTextContent('theft: Phone snatched');
  fireEvent.click(screen.getByRole('button', { name: /Agree with it/ }));
  expect(onAgree).toHaveBeenCalledTimes(1);
});

test('personal data needs a second, explicit choice', () => {
  const onConfirm = jest.fn();
  render(<PersonalDataNotice found={['phone', 'link']} onConfirm={onConfirm} onEdit={jest.fn()} />);
  expect(screen.getByRole('alert')).toHaveTextContent('contain a phone number and a link');
  fireEvent.click(screen.getByRole('button', { name: 'Post anyway' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

test('popup: others can agree and flag; the author can delete instead of flag', () => {
  const handlers = { onUpvote: jest.fn(), onFlag: jest.fn(), onDelete: jest.fn() };
  const { rerender } = render(<ReportActions report={report} {...handlers} />);
  fireEvent.click(screen.getByRole('button', { name: 'Flag this report as wrong or abusive' }));
  expect(handlers.onFlag).toHaveBeenCalledWith('r1');
  expect(screen.queryByRole('button', { name: 'Delete my report' })).not.toBeInTheDocument();

  rerender(<ReportActions report={{ ...report, hasFlagged: true }} {...handlers} />);
  expect(screen.getByRole('button', { name: 'You flagged this report' })).toBeDisabled();

  rerender(<ReportActions report={{ ...report, isMine: true }} {...handlers} />);
  expect(screen.queryByRole('button', { name: /Flag/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delete my report' }));
  expect(handlers.onDelete).toHaveBeenCalledWith('r1');
});

test('area results are merged into the list without duplicates', () => {
  const merged = mergeReports([{ _id: 'a' }, { _id: 'b' }], [{ _id: 'b' }, { _id: 'c' }]);
  expect(merged.map((r) => r._id)).toEqual(['a', 'b', 'c']);
});
