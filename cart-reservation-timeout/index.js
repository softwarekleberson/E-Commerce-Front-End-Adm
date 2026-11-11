const API_URL = "http://localhost:8080";

document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("form");
    const minutesInput = document.getElementById("minutes");
    const status = document.getElementById("status");
    const saveButton = document.getElementById("save-timeout");
    let savedMinutes = "";

    form.addEventListener("reset", () => {
        window.setTimeout(() => {
            minutesInput.value = savedMinutes;
            setStatus("");
        });
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const minutes = Number(minutesInput.value);
        if (!Number.isInteger(minutes) || minutes <= 0) {
            setStatus("Enter a positive whole number of minutes.", true);
            return;
        }

        const token = getToken();
        if (!token) return;

        setSaving(true);
        setStatus("Saving reservation time...");
        try {
            const response = await fetch(`${API_URL}/adm/cart-reservation-timeout`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "Authorization": `Bearer ${token}`
                },
                body: JSON.stringify({ minutes })
            });

            if (response.status === 401 || response.status === 403) {
                redirectToLogin();
                return;
            }
            if (!response.ok) {
                throw new Error(await getErrorMessage(response, "Could not save the reservation time."));
            }

            const result = await response.json();
            savedMinutes = String(result.minutes);
            minutesInput.value = savedMinutes;
            setStatus("Reservation time saved successfully.");
        } catch (error) {
            console.error("Error saving cart reservation timeout:", error);
            setStatus(error.message || "Could not save the reservation time.", true);
        } finally {
            setSaving(false);
        }
    });

    loadTimeout();

    async function loadTimeout() {
        const token = getToken();
        if (!token) return;

        setSaving(true);
        setStatus("Loading current reservation time...");
        try {
            const response = await fetch(`${API_URL}/adm/cart-reservation-timeout`, {
                headers: {
                    "Accept": "application/json",
                    "Authorization": `Bearer ${token}`
                }
            });

            if (response.status === 401 || response.status === 403) {
                redirectToLogin();
                return;
            }
            if (!response.ok) {
                throw new Error(await getErrorMessage(response, "Could not load the reservation time."));
            }

            const result = await response.json();
            if (!Number.isInteger(result.minutes) || result.minutes <= 0) {
                throw new Error("The server returned an invalid reservation time.");
            }

            savedMinutes = String(result.minutes);
            minutesInput.value = savedMinutes;
            setStatus("");
        } catch (error) {
            console.error("Error loading cart reservation timeout:", error);
            setStatus(error.message || "Could not load the reservation time.", true);
        } finally {
            setSaving(false);
        }
    }

    function getToken() {
        const token = localStorage.getItem("token");
        if (!token) redirectToLogin();
        return token;
    }

    function redirectToLogin() {
        localStorage.removeItem("token");
        window.location.href = "/login.html";
    }

    function setSaving(isSaving) {
        minutesInput.disabled = isSaving;
        saveButton.disabled = isSaving;
    }

    function setStatus(message, isError = false) {
        status.textContent = message;
        status.dataset.state = isError ? "error" : "info";
    }
});

async function getErrorMessage(response, fallback) {
    try {
        const error = await response.json();
        return error.message || fallback;
    } catch {
        return fallback;
    }
}
