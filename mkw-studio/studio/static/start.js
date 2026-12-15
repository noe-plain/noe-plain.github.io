"use strict";
icons();
MKWQuickExport.mountShortcut($("#export"), (preset) =>
  chooseStep("export", preset),
);
busy = true;
const startDialog = $("#startDialog");
startDialog.addEventListener("cancel", (event) => event.preventDefault());
MKWWorkspaceCompatibility.start(async () => {
  if (typeof startDialog.showModal === "function") startDialog.showModal();
  else startDialog.setAttribute("open", "");
  const finishLoading = MKWUIControls.loading("#startStatus");
  try {
    await MKWBrowser.init();
    await MKWSetupSession.recover();
    // A temporary failure to fetch the optional setup must not prevent Studio use.
    const seeded = await MKWSetupSession.useStandard().catch(() => false);
    if (!seeded) await loadFonts();
    render();
    MKWFields.notice($("#startStatus"), "");
  } catch (error) {
    MKWFields.notice(
      $("#startStatus"),
      "Start nur eingeschränkt möglich: " + error.message,
      true,
    );
  }
  finishLoading();
  $("#startCampaignPreview").disabled =
    $("#startOpen").disabled =
    $("#startTemplates").disabled =
    $("#startDesigner").disabled =
      false;
  $("#startOpen").onclick = () =>
    MKWProjects.library().catch((error) => MKWProjects.notice(error.message));
  $("#startCampaignPreview").onclick = () =>
    MKWProjectSetup.open({ mode: "preview" });
  $("#startDesigner").onclick = () =>
    MKWProjectSetup.open({ mode: "carousel" });
  await MKWProjects.resumeReload();
  if (startDialog.open && MKWSignatureBanner.requested)
    await MKWTemplateGallery.open(MKWSignatureBanner.templateId);
  if (window.MKWPageManagementTest) {
    document.title = "Seitenmanagement testen · Sujet Studio";
    MKWProjectSetup.open({ mode: "carousel" });
  }
});

MKWTextHyphen.onChange(() => {
  if (MKWTextHyphen.error) {
    MKWProjects.notice(MKWTextHyphen.error.message);
    return;
  }
  if (p.carousel) {
    const edit = carouselUI.editing,
      o = edit && p.carousel.objects.find((o) => o.id === edit.id),
      range = o ? carouselEditableSelection(edit.el) : null;
    if (o) {
      carouselFormatEditable(edit.el, o);
      if (range) MKWTypography.restoreSelection(edit.el, range);
    }
    carouselRefresh();
  } else {
    draw();
    syncOverlays();
  }
});
