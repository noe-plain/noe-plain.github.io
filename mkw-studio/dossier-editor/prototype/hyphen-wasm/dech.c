/* Bridge to the original libhyphen. Dictionary contents are loaded from memory,
 * not from a host file system. Browser test code never exports project text. */
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include "hyphen.h"

static HyphenDict *dict;

void *dech_alloc(size_t size) { return malloc(size); }
void dech_free(void *address) { free(address); }

void dech_close(void) {
    if (dict) hnj_hyphen_free(dict);
    dict = NULL;
}

int dech_open(const char *bytes, size_t length) {
    if (!bytes || length > 4 * 1024 * 1024 || length < 10 ||
        memcmp(bytes, "ISO8859-1\n", 10) != 0)
        return -1;
    dech_close();
    dict = hnj_hyphen_load_data(bytes, length);
    return dict ? 0 : -1;
}

int dech_breaks(const char *word, int length, unsigned char *stops,
                int left, int right) {
    if (!dict || !word || !stops || length < 2 || length > 160 ||
        left < 2 || left > 10 || right < 2 || right > 10)
        return -1;
    char hyphens[165] = {0};
    char **rep = NULL;
    int *pos = NULL, *cut = NULL;
    int result = hnj_hyphen_hyphenate3(dict, word, length, hyphens, NULL,
        &rep, &pos, &cut, left, right, dict->clhmin, dict->crhmin);
    for (int i = 0; i < length; ++i) {
        int offset = i + 1;
        /* This bridge emits only discretionary breaks without rewriting the word. */
        stops[i] = !result && offset >= left && length - offset >= right &&
            hyphens[i] >= '0' && hyphens[i] <= '9' && (hyphens[i] & 1) &&
            !(rep && rep[i]);
        if (rep) free(rep[i]);
    }
    free(rep);
    free(pos);
    free(cut);
    return result;
}
