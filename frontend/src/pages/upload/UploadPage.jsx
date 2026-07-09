/**
 * Copyright IBM Corp. 2025
 *
 * This source code is licensed under the Apache-2.0 license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { useState, useRef } from 'react';
import {
  Button,
  Column,
  FileUploader,
  Grid,
  InlineLoading,
  InlineNotification,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Tag,
  TextArea,
  Tile,
} from '@carbon/react';
import { PageHeader } from '@carbon/ibm-products';
import { PageLayout } from '../../layouts/page-layout';
import { Footer } from '../../components/footer/Footer';
import {
  validateFile,
  submitFileUpload,
  submitTextSubmission,
} from '../../api/uploads';

// Styles imported via index.scss

/**
 * UploadPage — Contract upload page.
 *
 * Satisfies the frontend slice defined in tasks.md:
 *   - File selection with client-side validation (AC-01, AC-02, AC-03)
 *   - Plain-text paste submission (AC-04)
 *   - Submit to POST /api/analyses
 *   - Display job ID and processing status from the response (design §1.2.1 step 7)
 *
 * The two input methods are mutually exclusive (FR-01).
 */
const UploadPage = () => {
  // ── tab state ──────────────────────────────────────────────────────────────
  // 0 = file upload, 1 = paste text (FR-01: mutually exclusive per session)
  const [activeTabIndex, setActiveTabIndex] = useState(0);

  // ── file-upload state ─────────────────────────────────────────────────────
  const [fileValidationError, setFileValidationError] = useState(null);

  // ── text-paste state ──────────────────────────────────────────────────────
  const [pastedText, setPastedText] = useState('');
  const [textError, setTextError] = useState(null);

  // ── shared submission state ────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  // ── queue / result state ──────────────────────────────────────────────────
  const [queueEntry, setQueueEntry] = useState(null); // { analysisId, status, documentName, submittedAt }

  // FileUploader keeps its own internal file list; we capture the selected
  // File object through the onChange callback so we can submit it ourselves.
  const selectedFileRef = useRef(null);

  // ── handlers ──────────────────────────────────────────────────────────────

  const handleFileChange = (_, { addedFiles }) => {
    setFileValidationError(null);
    setSubmitError(null);
    setQueueEntry(null);

    const file = addedFiles?.[0];
    if (!file) {
      selectedFileRef.current = null;
      return;
    }

    const validation = validateFile(file);
    if (!validation.valid) {
      setFileValidationError(validation.message);
      selectedFileRef.current = null;
      return;
    }

    selectedFileRef.current = file;
  };

  const handleTabChange = ({ selectedIndex }) => {
    // Switching tab clears any errors so the user starts fresh (FR-01: one
    // method active per session)
    setActiveTabIndex(selectedIndex);
    setFileValidationError(null);
    setTextError(null);
    setSubmitError(null);
    setQueueEntry(null);
    selectedFileRef.current = null;
    setPastedText('');
  };

  const handleSubmitFile = async () => {
    setSubmitError(null);

    const file = selectedFileRef.current;
    if (!file) {
      setFileValidationError('Please select a file before submitting.');
      return;
    }

    // Re-run client-side validation as defense-in-depth (AD-05)
    const validation = validateFile(file);
    if (!validation.valid) {
      setFileValidationError(validation.message);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitFileUpload(file);
      setQueueEntry(result);
    } catch (err) {
      setSubmitError(mapErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitText = async () => {
    setSubmitError(null);
    setTextError(null);

    const trimmed = pastedText.trim();
    if (!trimmed) {
      setTextError('Contract text cannot be empty.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitTextSubmission({ text: trimmed });
      setQueueEntry(result);
    } catch (err) {
      setSubmitError(mapErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  // ── helpers ────────────────────────────────────────────────────────────────

  const mapErrorMessage = (err) => {
    switch (err.errorCode) {
      case 'file_too_large':
        return 'File exceeds the 20 MB size limit. Please choose a smaller file.';
      case 'unsupported_type':
        return 'Only PDF and DOCX files are accepted.';
      case 'no_file':
        return 'No file was received by the server. Please try again.';
      case 'missing_text':
      case 'empty_text':
        return 'Contract text cannot be empty.';
      default:
        return err.message || 'An unexpected error occurred. Please try again.';
    }
  };

  const isFileTab = activeTabIndex === 0;
  const canSubmit =
    !submitting &&
    !queueEntry &&
    (isFileTab ? true : pastedText.trim().length > 0);

  // ── render ─────────────────────────────────────────────────────────────────

  return (
    <PageLayout
      className="cra--upload-page"
      fallback={<p>Loading upload page…</p>}
    >
      <PageHeader
        title="Upload Contract"
        className="cra--upload-page__header"
      />

      <Grid>
        <Column sm={4} md={8} lg={12}>
          {/* Input-method selector (FR-01: mutually exclusive) */}
          <Tabs
            className="cra--upload-page__tabs"
            selectedIndex={activeTabIndex}
            onChange={handleTabChange}
          >
            <TabList aria-label="Contract submission method">
              <Tab>Upload file</Tab>
              <Tab>Paste text</Tab>
            </TabList>

            <TabPanels>
              {/* ── Tab 0: file upload ────────────────────────────────────── */}
              <TabPanel className="cra--upload-page__tab-panel">
                {fileValidationError && (
                  <InlineNotification
                    className="cra--upload-page__notification"
                    kind="error"
                    title="File rejected: "
                    subtitle={fileValidationError}
                    onCloseButtonClick={() => setFileValidationError(null)}
                    lowContrast
                  />
                )}

                <div className="cra--upload-page__file-container cds--file__container">
                  <FileUploader
                    labelTitle="Contract file"
                    labelDescription="Accepted formats: PDF, DOCX. Maximum size: 20 MB."
                    buttonLabel="Select file"
                    buttonKind="tertiary"
                    filenameStatus="edit"
                    accept={['.pdf', '.docx']}
                    multiple={false}
                    iconDescription="Remove file"
                    onChange={handleFileChange}
                    disabled={submitting || !!queueEntry}
                  />
                </div>

                {submitError && !queueEntry && (
                  <InlineNotification
                    className="cra--upload-page__notification"
                    kind="error"
                    title="Submission failed: "
                    subtitle={submitError}
                    onCloseButtonClick={() => setSubmitError(null)}
                    lowContrast
                  />
                )}

                <div className="cra--upload-page__actions">
                  {!submitting ? (
                    <Button
                      kind="primary"
                      onClick={handleSubmitFile}
                      disabled={!canSubmit}
                    >
                      Analyze contract
                    </Button>
                  ) : (
                    <InlineLoading
                      description="Submitting…"
                      status="active"
                      aria-live="polite"
                    />
                  )}
                </div>
              </TabPanel>

              {/* ── Tab 1: paste text ─────────────────────────────────────── */}
              <TabPanel className="cra--upload-page__tab-panel">
                <TextArea
                  id="contract-text"
                  className="cra--upload-page__textarea"
                  labelText="Contract text"
                  helperText="Paste the full contract text here."
                  rows={12}
                  value={pastedText}
                  invalid={!!textError}
                  invalidText={textError}
                  onChange={(e) => {
                    setPastedText(e.target.value);
                    if (textError) setTextError(null);
                  }}
                  disabled={submitting || !!queueEntry}
                />

                {submitError && !queueEntry && (
                  <InlineNotification
                    className="cra--upload-page__notification"
                    kind="error"
                    title="Submission failed: "
                    subtitle={submitError}
                    onCloseButtonClick={() => setSubmitError(null)}
                    lowContrast
                  />
                )}

                <div className="cra--upload-page__actions">
                  {!submitting ? (
                    <Button
                      kind="primary"
                      onClick={handleSubmitText}
                      disabled={!canSubmit}
                    >
                      Analyze contract
                    </Button>
                  ) : (
                    <InlineLoading
                      description="Submitting…"
                      status="active"
                      aria-live="polite"
                    />
                  )}
                </div>
              </TabPanel>
            </TabPanels>
          </Tabs>

          {/* ── Queue entry / processing status (design §1.2.1 step 7) ─── */}
          {queueEntry && (
            <Tile className="cra--upload-page__queue-tile">
              <h2 style={{ marginBlockEnd: '1rem' }}>Processing status</h2>

              <Tag type="blue" style={{ marginBlockEnd: '1rem' }}>
                {queueEntry.status}
              </Tag>

              <dl>
                <dt>Job ID</dt>
                <dd>
                  <code>{queueEntry.analysisId}</code>
                </dd>

                <dt>Document</dt>
                <dd>{queueEntry.documentName}</dd>

                <dt>Submitted</dt>
                <dd>
                  {new Date(queueEntry.submittedAt).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </dd>
              </dl>
            </Tile>
          )}
        </Column>
      </Grid>

      <Footer />
    </PageLayout>
  );
};

export default UploadPage;
