from django.core.exceptions import RequestDataTooBig
from rest_framework.exceptions import APIException
from rest_framework.response import Response
from rest_framework.views import exception_handler


class Problem(APIException):
    def __init__(self, message, status=502, code="provider"):
        self.status_code = status
        super().__init__(message, code)


def handler(exc, context):
    if isinstance(exc, RequestDataTooBig):
        exc = Problem("Body too large.", 413, "size")
    r = exception_handler(exc, context)
    if r is None:
        return Response(
            {
                "code": "internal",
                "message": "Analysis failed. Please retry.",
                "fields": {},
                "retryable": True,
            },
            status=500,
        )
    fields = r.data if isinstance(r.data, dict) and "detail" not in r.data else {}
    detail = r.data.get("detail") if isinstance(r.data, dict) else None
    r.data = {
        "code": getattr(detail, "code", "invalid"),
        "message": str(detail or "Check the trip inputs."),
        "fields": fields,
        "retryable": r.status_code >= 500 or r.status_code == 429,
    }
    return r
