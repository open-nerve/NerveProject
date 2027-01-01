/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
import { HideOutline, ShowOutline } from "@makeplane/propel/icons";
// nerve imports
import { Field, FieldError } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { E_PASSWORD_STRENGTH } from "@nerve/constants";
import { useTranslation } from "@nerve/i18n";
import { Button } from "@nerve/propel/button";
import { TOAST_TYPE, setToast } from "@nerve/propel/toast";
import { PasswordStrengthIndicator } from "@nerve/ui";
import { getPasswordStrength } from "@nerve/utils";
// components
import { ApiTokenList } from "@/components/api-token/token-list";
import { ProfileSettingsHeading } from "@/components/settings/profile/heading";
// hooks
import { useUser } from "@/hooks/store/user";
import { usePasswordStrengthLabels } from "@/hooks/use-password-strength-labels";
import { useRefusalToast } from "@/hooks/use-refusal-toast";
// lib
import { problemCode } from "@/lib/api-error";
import { errorMessageKey, fieldErrorKeys } from "@/lib/error-messages";
import { followInSession } from "@/lib/in-session";
import { useRefusedFocus } from "@/lib/refused-focus";

export interface FormValues {
  old_password: string;
  new_password: string;
  confirm_password: string;
}

const defaultValues: FormValues = {
  old_password: "",
  new_password: "",
  confirm_password: "",
};

const defaultShowPassword = {
  oldPassword: false,
  password: false,
  confirmPassword: false,
};

export const SecurityProfileSettings = observer(function SecurityProfileSettings() {
  // store
  const { changePassword } = useUser();
  // states
  const [showPassword, setShowPassword] = useState(defaultShowPassword);
  const [isPasswordInputFocused, setIsPasswordInputFocused] = useState(false);
  const [isRetryPasswordInputFocused, setIsRetryPasswordInputFocused] = useState(false);

  // use form
  const {
    control,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting, submitCount },
    reset,
  } = useForm<FormValues>({ defaultValues, shouldFocusError: false });
  // the first field refused takes the focus once its message shows (useRefusedFocus), not react-hook-form's before
  const formRef = useRefusedFocus<HTMLFormElement>(submitCount);
  // derived values
  const oldPassword = watch("old_password");
  const password = watch("new_password");
  const confirmPassword = watch("confirm_password");
  // i18n
  const { t } = useTranslation();
  const toastRefusal = useRefusalToast("auth.common.password.toast.change_password.error.title");
  const passwordStrengthLabels = usePasswordStrengthLabels();

  const isNewPasswordSameAsOldPassword = oldPassword !== "" && password !== "" && password === oldPassword;

  const handleShowPassword = (key: keyof typeof showPassword) =>
    setShowPassword((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleChangePassword = async (formData: FormValues) => {
    const { old_password, new_password } = formData;
    // Only in the session the change was sent in (M3 design 7.1): the form empties and says nerve made it; a refusal
    // shows under the field it is about, anything else in a toast (M2 design 7.3).
    await followInSession(() => changePassword({ current_password: old_password, new_password }), {
      done: () => {
        reset(defaultValues);
        setShowPassword(defaultShowPassword);
        setToast({
          type: TOAST_TYPE.SUCCESS,
          title: t("auth.common.password.toast.change_password.success.title"),
          message: t("auth.common.password.toast.change_password.success.message"),
        });
      },
      failed: (error) => {
        if (problemCode(error) === "identity.current_password_incorrect") {
          setError("old_password", { type: "manual", message: t(errorMessageKey(error)) });
          return;
        }
        const newPassword = fieldErrorKeys(error).new_password;
        if (newPassword !== undefined) {
          setError("new_password", { type: "manual", message: t(newPassword) });
          return;
        }
        toastRefusal(error);
      },
    });
  };

  const isButtonDisabled =
    getPasswordStrength(password) != E_PASSWORD_STRENGTH.STRENGTH_VALID ||
    oldPassword.trim() === "" ||
    password.trim() === "" ||
    confirmPassword.trim() === "" ||
    password !== confirmPassword ||
    password === oldPassword;

  const renderPasswordMatchError = !isRetryPasswordInputFocused || confirmPassword.length >= password.length;
  // the page's own messages, beside the form's errors: each marks its field invalid, and describes it
  const showsSameAsOld = isNewPasswordSameAsOldPassword && !isPasswordInputFocused;
  const showsMismatch = !!confirmPassword && password !== confirmPassword && renderPasswordMatchError;

  return (
    <div className="size-full">
      <ProfileSettingsHeading title={t("auth.common.password.change_password.label.default")} />
      <form ref={formRef} onSubmit={handleSubmit(handleChangePassword)} className="mt-7 flex flex-col gap-8">
        <div className="flex flex-col gap-y-7">
          <div className="flex flex-col gap-y-2">
            <h4 className="text-13">{t("auth.common.password.current_password.label")}</h4>
            <Controller
              control={control}
              name="old_password"
              rules={{
                required: t("common.errors.required"),
              }}
              render={({ field: { value, onChange, ref } }) => (
                <Field name="old_password" invalid={Boolean(errors.old_password)}>
                  <InputGroup size="2xl">
                    <Input
                      ref={ref}
                      size="2xl"
                      id="old_password"
                      type={showPassword?.oldPassword ? "text" : "password"}
                      value={value}
                      onChange={onChange}
                      placeholder={t("old_password")}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="grid size-5 place-items-center"
                      onClick={() => handleShowPassword("oldPassword")}
                      aria-label={t(
                        showPassword?.oldPassword
                          ? "aria_labels.auth_forms.hide_password"
                          : "aria_labels.auth_forms.show_password"
                      )}
                    >
                      {showPassword?.oldPassword ? (
                        <HideOutline className="size-5 text-placeholder" />
                      ) : (
                        <ShowOutline className="size-5 text-placeholder" />
                      )}
                    </button>
                  </InputGroup>
                  {errors.old_password?.message && (
                    <FieldError match size="lg">
                      {errors.old_password.message}
                    </FieldError>
                  )}
                </Field>
              )}
            />
          </div>
          <div className="grid gap-x-4 gap-y-7 sm:grid-cols-2">
            <div className="flex flex-col gap-y-2">
              <h4 className="text-13">{t("auth.common.password.new_password.label")}</h4>
              <Controller
                control={control}
                name="new_password"
                rules={{
                  required: t("common.errors.required"),
                }}
                render={({ field: { value, onChange, ref } }) => (
                  <Field name="new_password" invalid={Boolean(errors.new_password) || showsSameAsOld}>
                    <InputGroup size="2xl">
                      <Input
                        ref={ref}
                        size="2xl"
                        id="new_password"
                        type={showPassword?.password ? "text" : "password"}
                        value={value}
                        placeholder={t("auth.common.password.new_password.placeholder")}
                        onChange={onChange}
                        onFocus={() => setIsPasswordInputFocused(true)}
                        onBlur={() => setIsPasswordInputFocused(false)}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="grid size-5 place-items-center"
                        onClick={() => handleShowPassword("password")}
                        aria-label={t(
                          showPassword?.password
                            ? "aria_labels.auth_forms.hide_password"
                            : "aria_labels.auth_forms.show_password"
                        )}
                      >
                        {showPassword?.password ? (
                          <HideOutline className="size-5 text-placeholder" />
                        ) : (
                          <ShowOutline className="size-5 text-placeholder" />
                        )}
                      </button>
                    </InputGroup>
                    <PasswordStrengthIndicator password={password} labels={passwordStrengthLabels} />
                    {errors.new_password?.message && (
                      <FieldError match size="lg">
                        {errors.new_password.message}
                      </FieldError>
                    )}
                    {showsSameAsOld && (
                      <FieldError match size="lg">
                        {t("new_password_must_be_different_from_old_password")}
                      </FieldError>
                    )}
                  </Field>
                )}
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <h4 className="text-13">{t("auth.common.password.confirm_password.label")}</h4>
              <Controller
                control={control}
                name="confirm_password"
                rules={{
                  required: t("common.errors.required"),
                }}
                render={({ field: { value, onChange, ref } }) => (
                  <Field name="confirm_password" invalid={Boolean(errors.confirm_password) || showsMismatch}>
                    <InputGroup size="2xl">
                      <Input
                        ref={ref}
                        size="2xl"
                        id="confirm_password"
                        type={showPassword?.confirmPassword ? "text" : "password"}
                        placeholder={t("auth.common.password.confirm_password.placeholder")}
                        value={value}
                        onChange={onChange}
                        onFocus={() => setIsRetryPasswordInputFocused(true)}
                        onBlur={() => setIsRetryPasswordInputFocused(false)}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="grid size-5 place-items-center"
                        onClick={() => handleShowPassword("confirmPassword")}
                        aria-label={t(
                          showPassword?.confirmPassword
                            ? "aria_labels.auth_forms.hide_password"
                            : "aria_labels.auth_forms.show_password"
                        )}
                      >
                        {showPassword?.confirmPassword ? (
                          <HideOutline className="size-5 text-placeholder" />
                        ) : (
                          <ShowOutline className="size-5 text-placeholder" />
                        )}
                      </button>
                    </InputGroup>
                    {showsMismatch && (
                      <FieldError match size="xl">
                        {t("auth.common.password.errors.match")}
                      </FieldError>
                    )}
                  </Field>
                )}
              />
            </div>
          </div>
          <div>
            <Button variant="primary" size="xl" type="submit" loading={isSubmitting} disabled={isButtonDisabled}>
              {isSubmitting
                ? `${t("auth.common.password.change_password.label.submitting")}`
                : t("auth.common.password.change_password.label.default")}
            </Button>
          </div>
        </div>
      </form>
      <section className="mt-12 flex flex-col gap-4">
        <ProfileSettingsHeading
          title={t("account_settings.connections.title")}
          description={t("account_settings.connections.description")}
        />
        <a href="/settings/connections" className="w-fit text-13 font-medium underline">
          {t("account_settings.connections.manage")}
        </a>
      </section>
      <section className="mt-12 flex flex-col gap-4">
        <ProfileSettingsHeading
          title={t("account_settings.security.api_tokens.title")}
          description={t("account_settings.security.api_tokens.description")}
        />
        <ApiTokenList
          empty={<p className="text-13 text-placeholder">{t("account_settings.security.api_tokens.empty")}</p>}
        />
      </section>
    </div>
  );
});
